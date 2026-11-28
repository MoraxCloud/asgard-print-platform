import { annotationViewportPoint, createAnnotation } from './annotations';
import { streamChatCompletion } from './openai-client';
import { buildSystemPrompt, buildTurnContext, TEMPLATE_CHANGE_TOOL } from './prompt';
import { AI_ASSISTANT_STYLES } from './styles';
import { applyTemplateChanges, parseTemplateChangeProposal, summarizeTemplateChanges, } from './template-changes';
export function mountAIAssistant(options) {
    const designer = options.designer;
    if (typeof designer.getDesignerSnapshot !== 'function'
        || typeof designer.subscribeDesignerState !== 'function'
        || typeof designer.applyTemplate !== 'function') {
        throw new Error('AI 助手需要包含设计器桥接 API 的较新 canvas 版本');
    }
    const doc = options.container?.ownerDocument ?? document;
    const host = options.container ?? doc.body;
    const style = doc.createElement('style');
    style.setAttribute('data-worm-ai-assistant', '');
    style.textContent = AI_ASSISTANT_STYLES;
    doc.head.appendChild(style);
    const root = doc.createElement('div');
    root.className = 'wpa-ai-root';
    root.innerHTML = `
    <div class="wpa-ai-pins"></div>
    <button type="button" class="wpa-ai-launcher" hidden>AI 助手</button>
    <section class="wpa-ai-panel" aria-label="AI 助手">
      <header class="wpa-ai-head">
        <span class="wpa-ai-title"></span>
        <span class="wpa-ai-model"></span>
        <button type="button" class="wpa-ai-icon-btn wpa-ai-close" aria-label="关闭">×</button>
      </header>
      <div class="wpa-ai-actions">
        <button type="button" class="wpa-ai-btn wpa-ai-annotate">添加批注</button>
        <span class="wpa-ai-context-hint"></span>
      </div>
      <div class="wpa-ai-annotation-editor" hidden>
        <textarea class="wpa-ai-annotation-input" rows="3" placeholder="描述要修改什么，AI 会结合当前模板处理"></textarea>
        <div class="wpa-ai-editor-actions">
          <button type="button" class="wpa-ai-btn wpa-ai-cancel-annotation">取消</button>
          <button type="button" class="wpa-ai-btn primary wpa-ai-save-annotation">保存批注</button>
        </div>
      </div>
      <div class="wpa-ai-annotations"></div>
      <div class="wpa-ai-messages" role="log" aria-live="polite"></div>
      <div class="wpa-ai-proposal" hidden>
        <div class="wpa-ai-proposal-title">修改方案待确认</div>
        <div class="wpa-ai-proposal-summary"></div>
        <div class="wpa-ai-diff"></div>
        <div class="wpa-ai-proposal-actions">
          <button type="button" class="wpa-ai-btn wpa-ai-cancel-proposal">取消</button>
          <button type="button" class="wpa-ai-btn primary wpa-ai-confirm">确认应用</button>
        </div>
      </div>
      <div class="wpa-ai-error" hidden><span class="wpa-ai-error-text"></span> <button type="button" class="wpa-ai-btn wpa-ai-retry">重试</button></div>
      <div class="wpa-ai-composer-wrap">
        <textarea class="wpa-ai-composer" rows="3" placeholder="描述要修改的内容，或直接引用画布批注"></textarea>
        <div class="wpa-ai-composer-actions">
          <span class="wpa-ai-composer-tip">Ctrl/⌘ + Enter 发送</span>
          <div class="wpa-ai-composer-buttons">
            <button type="button" class="wpa-ai-btn wpa-ai-stop" hidden>停止</button>
            <button type="button" class="wpa-ai-btn primary wpa-ai-send">发送</button>
          </div>
        </div>
      </div>
    </section>`;
    host.appendChild(root);
    const panel = root.querySelector('.wpa-ai-panel');
    const launcher = root.querySelector('.wpa-ai-launcher');
    const annotateButton = root.querySelector('.wpa-ai-annotate');
    const contextHint = root.querySelector('.wpa-ai-context-hint');
    const annotationEditor = root.querySelector('.wpa-ai-annotation-editor');
    const annotationInput = root.querySelector('.wpa-ai-annotation-input');
    const annotationList = root.querySelector('.wpa-ai-annotations');
    const pins = root.querySelector('.wpa-ai-pins');
    const messages = root.querySelector('.wpa-ai-messages');
    const proposalBox = root.querySelector('.wpa-ai-proposal');
    const proposalSummary = root.querySelector('.wpa-ai-proposal-summary');
    const proposalDiff = root.querySelector('.wpa-ai-diff');
    const errorBox = root.querySelector('.wpa-ai-error');
    const errorText = root.querySelector('.wpa-ai-error-text');
    const composer = root.querySelector('.wpa-ai-composer');
    const sendButton = root.querySelector('.wpa-ai-send');
    const stopButton = root.querySelector('.wpa-ai-stop');
    root.querySelector('.wpa-ai-title').textContent = options.title ?? 'AI 助手';
    root.querySelector('.wpa-ai-model').textContent = options.model;
    let current = options.designer.getDesignerSnapshot();
    let annotations = [];
    let activeAnnotationId = null;
    let editorAnnotationId = null;
    let annotating = false;
    let busy = false;
    let disposed = false;
    let controller = null;
    let pending = null;
    let lastPrompt = '';
    let errorMessage = '';
    let annotationSequence = 0;
    let messageSequence = 0;
    const apiMessages = [];
    const viewMessages = [];
    function renderPins() {
        pins.replaceChildren();
        for (const annotation of annotations) {
            if (annotation.resolved)
                continue;
            const point = annotationViewportPoint(annotation, current);
            if (!point)
                continue;
            const pin = doc.createElement('button');
            pin.type = 'button';
            pin.className = 'wpa-ai-pin';
            pin.style.left = `${point.x}px`;
            pin.style.top = `${point.y}px`;
            pin.textContent = String(annotations.indexOf(annotation) + 1);
            pin.title = annotation.text || '编辑批注';
            pin.addEventListener('click', () => {
                activeAnnotationId = annotation.id;
                renderAnnotationEditor();
                renderAnnotationList();
                annotationInput.focus();
            });
            pins.appendChild(pin);
        }
    }
    function renderContextHint() {
        const unresolved = annotations.filter(annotation => !annotation.resolved).length;
        contextHint.textContent = `${unresolved} 条批注 · ${current.selectedElementIds.length} 个选中元素`;
    }
    function annotationTarget(annotation) {
        const anchor = annotation.anchor;
        if (anchor.kind === 'point')
            return `第 ${annotation.pageIndex + 1} 页 · 画布位置`;
        const element = current.elements.find(item => item.id === anchor.elementId);
        return element ? `${element.type} · ${element.id}` : '关联元素已删除';
    }
    function renderAnnotationList() {
        annotationList.replaceChildren();
        const unresolved = annotations.filter(annotation => !annotation.resolved);
        if (!unresolved.length) {
            const empty = doc.createElement('div');
            empty.className = 'wpa-ai-annotation-empty';
            empty.textContent = '还没有批注。点击“添加批注”，再点击画布元素或空白区域。';
            annotationList.appendChild(empty);
            return;
        }
        for (const annotation of unresolved) {
            const item = doc.createElement('div');
            item.className = 'wpa-ai-annotation-item';
            const main = doc.createElement('div');
            main.className = 'wpa-ai-annotation-main';
            const text = doc.createElement('div');
            text.className = 'wpa-ai-annotation-text';
            text.textContent = annotation.text;
            const meta = doc.createElement('div');
            meta.className = 'wpa-ai-annotation-meta';
            meta.textContent = annotationTarget(annotation);
            main.append(text, meta);
            const tools = doc.createElement('div');
            tools.className = 'wpa-ai-annotation-tools';
            const edit = doc.createElement('button');
            edit.type = 'button';
            edit.className = 'wpa-ai-icon-btn';
            edit.textContent = '编辑';
            edit.addEventListener('click', () => {
                activeAnnotationId = annotation.id;
                renderAnnotationEditor();
                annotationInput.focus();
            });
            const resolve = doc.createElement('button');
            resolve.type = 'button';
            resolve.className = 'wpa-ai-icon-btn';
            resolve.textContent = '解决';
            resolve.addEventListener('click', () => {
                annotation.resolved = true;
                if (activeAnnotationId === annotation.id)
                    activeAnnotationId = null;
                renderAnnotations();
            });
            const remove = doc.createElement('button');
            remove.type = 'button';
            remove.className = 'wpa-ai-icon-btn';
            remove.textContent = '删除';
            remove.addEventListener('click', () => {
                annotations = annotations.filter(item => item.id !== annotation.id);
                if (activeAnnotationId === annotation.id)
                    activeAnnotationId = null;
                renderAnnotations();
            });
            tools.append(edit, resolve, remove);
            item.append(main, tools);
            annotationList.appendChild(item);
        }
    }
    function renderAnnotationEditor() {
        const annotation = annotations.find(item => item.id === activeAnnotationId && !item.resolved);
        if (!annotation) {
            annotationEditor.hidden = true;
            editorAnnotationId = null;
            return;
        }
        if (editorAnnotationId !== annotation.id)
            annotationInput.value = annotation.text;
        editorAnnotationId = annotation.id;
        annotationEditor.hidden = false;
    }
    function renderAnnotations() {
        renderPins();
        renderAnnotationList();
        renderAnnotationEditor();
        renderContextHint();
    }
    function renderMessages() {
        messages.replaceChildren();
        for (const message of viewMessages) {
            const row = doc.createElement('div');
            row.className = `wpa-ai-message ${message.role}${message.error ? ' error' : ''}`;
            const bubble = doc.createElement('div');
            bubble.className = 'wpa-ai-message-bubble';
            bubble.textContent = message.content;
            row.appendChild(bubble);
            messages.appendChild(row);
        }
        messages.scrollTop = messages.scrollHeight;
    }
    function appendMessage(role, content, error = false) {
        viewMessages.push({ id: ++messageSequence, role, content, error });
        renderMessages();
    }
    function renderProposal() {
        proposalBox.hidden = !pending;
        if (!pending)
            return;
        proposalSummary.textContent = pending.summary;
        proposalDiff.replaceChildren();
        const entries = [
            ['新增', pending.diff.added],
            ['修改', pending.diff.updated],
            ['移动', pending.diff.moved],
            ['删除', pending.diff.deleted],
            ['页面', pending.diff.pages],
        ];
        for (const [label, count] of entries) {
            const chip = doc.createElement('span');
            chip.textContent = `${label} ${count}`;
            proposalDiff.appendChild(chip);
        }
    }
    function renderError() {
        errorBox.hidden = !errorMessage;
        errorText.textContent = errorMessage;
    }
    function renderBusy() {
        sendButton.disabled = busy || !!pending;
        composer.disabled = busy;
        stopButton.hidden = !busy;
    }
    function stopAnnotation() {
        annotating = false;
        doc.body.classList.remove('wpa-ai-annotating');
        annotateButton.classList.remove('is-active');
        annotateButton.textContent = '添加批注';
    }
    function open() {
        panel.classList.remove('is-hidden');
        launcher.hidden = true;
    }
    function close() {
        stopAnnotation();
        panel.classList.add('is-hidden');
        launcher.hidden = false;
    }
    function startAnnotation() {
        open();
        annotating = true;
        doc.body.classList.add('wpa-ai-annotating');
        annotateButton.classList.add('is-active');
        annotateButton.textContent = '点击画布放置批注';
    }
    async function sendMessage(instruction) {
        const text = instruction.trim();
        if (!text || busy || pending || disposed)
            return;
        lastPrompt = text;
        composer.value = '';
        errorMessage = '';
        let hostContext = {};
        try {
            hostContext = options.getContext?.() ?? {};
        }
        catch (error) {
            hostContext = {};
            errorMessage = error instanceof Error ? error.message : String(error);
        }
        const requestSnapshot = current;
        const turnContext = buildTurnContext({
            instruction: text,
            snapshot: requestSnapshot,
            annotations,
            context: hostContext,
        });
        appendMessage('user', text);
        const assistantView = { id: ++messageSequence, role: 'assistant', content: '' };
        viewMessages.push(assistantView);
        busy = true;
        controller = new AbortController();
        renderBusy();
        renderError();
        renderMessages();
        try {
            const result = await streamChatCompletion({
                baseUrl: options.baseUrl,
                model: options.model,
                messages: [
                    { role: 'system', content: buildSystemPrompt() },
                    ...apiMessages,
                    { role: 'user', content: turnContext },
                ],
                tools: [TEMPLATE_CHANGE_TOOL],
                headers: options.headers,
                fetch: options.fetch,
                signal: controller.signal,
            }, delta => {
                assistantView.content += delta;
                renderMessages();
            });
            if (current.revision !== requestSnapshot.revision) {
                throw new Error('画布已变化，请重新发送指令以生成基于最新模板的方案');
            }
            const toolCall = result.toolCalls.find(call => call.name === TEMPLATE_CHANGE_TOOL.function.name);
            if (toolCall) {
                const proposal = parseTemplateChangeProposal(JSON.parse(toolCall.arguments));
                const nextTemplate = applyTemplateChanges(requestSnapshot.template, proposal.operations);
                pending = {
                    baseRevision: requestSnapshot.revision,
                    nextTemplate,
                    summary: proposal.summary,
                    diff: summarizeTemplateChanges(proposal.operations),
                };
                assistantView.content = result.content || `已生成修改方案：${proposal.summary}`;
            }
            else {
                assistantView.content = result.content || '我没有生成模板修改方案。';
            }
            apiMessages.push({ role: 'user', content: turnContext }, { role: 'assistant', content: assistantView.content });
        }
        catch (error) {
            if (error instanceof DOMException && error.name === 'AbortError') {
                assistantView.content += `${assistantView.content ? '\n\n' : ''}（已停止生成）`;
            }
            else {
                assistantView.error = true;
                assistantView.content = error instanceof Error ? error.message : String(error);
                errorMessage = assistantView.content;
            }
        }
        finally {
            busy = false;
            controller = null;
            renderBusy();
            renderError();
            renderProposal();
            renderMessages();
        }
    }
    function confirmProposal() {
        if (!pending || disposed)
            return;
        const proposal = pending;
        const result = options.designer.applyTemplate(proposal.nextTemplate, { baseRevision: proposal.baseRevision });
        pending = null;
        if (!result.ok) {
            errorMessage = result.message;
            appendMessage('assistant', result.message, true);
        }
        else {
            appendMessage('assistant', '修改已应用，可在设计器中撤销这次操作。');
            current = designer.getDesignerSnapshot();
            try {
                options.onTemplateApplied?.(proposal.nextTemplate);
            }
            catch (error) {
                errorMessage = `模板已应用，但宿主同步失败：${error instanceof Error ? error.message : String(error)}`;
            }
            renderAnnotations();
        }
        renderError();
        renderProposal();
        renderBusy();
    }
    function onDesignerMouseDown(event) {
        if (!annotating || disposed)
            return;
        const annotation = createAnnotation(current, event.clientX, event.clientY, `ann-${++annotationSequence}`, Date.now());
        if (!annotation)
            return;
        event.preventDefault();
        event.stopPropagation();
        annotations.push(annotation);
        activeAnnotationId = annotation.id;
        stopAnnotation();
        renderAnnotations();
        annotationInput.focus();
    }
    function onKeyDown(event) {
        if (event.key !== 'Escape')
            return;
        if (annotating)
            stopAnnotation();
        else if (activeAnnotationId) {
            activeAnnotationId = null;
            renderAnnotationEditor();
        }
    }
    function onComposerKeyDown(event) {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            void sendMessage(composer.value);
        }
    }
    root.querySelector('.wpa-ai-close').addEventListener('click', close);
    launcher.addEventListener('click', open);
    annotateButton.addEventListener('click', startAnnotation);
    root.querySelector('.wpa-ai-cancel-annotation').addEventListener('click', () => {
        activeAnnotationId = null;
        renderAnnotationEditor();
    });
    root.querySelector('.wpa-ai-save-annotation').addEventListener('click', () => {
        const annotation = annotations.find(item => item.id === activeAnnotationId);
        if (!annotation)
            return;
        const text = annotationInput.value.trim();
        if (text)
            annotation.text = text;
        else
            annotations = annotations.filter(item => item.id !== annotation.id);
        activeAnnotationId = null;
        renderAnnotations();
    });
    root.querySelector('.wpa-ai-cancel-proposal').addEventListener('click', () => {
        pending = null;
        renderProposal();
        renderBusy();
    });
    root.querySelector('.wpa-ai-confirm').addEventListener('click', confirmProposal);
    root.querySelector('.wpa-ai-retry').addEventListener('click', () => void sendMessage(lastPrompt));
    sendButton.addEventListener('click', () => void sendMessage(composer.value));
    stopButton.addEventListener('click', () => controller?.abort());
    composer.addEventListener('keydown', onComposerKeyDown);
    options.designer.addEventListener('mousedown', onDesignerMouseDown, true);
    doc.addEventListener('keydown', onKeyDown);
    const view = doc.defaultView ?? window;
    view.addEventListener('resize', renderPins);
    const unsubscribe = options.designer.subscribeDesignerState(snapshot => {
        current = snapshot;
        renderAnnotations();
    });
    renderAnnotations();
    renderMessages();
    renderBusy();
    open();
    return {
        open,
        close,
        startAnnotation,
        dispose() {
            if (disposed)
                return;
            disposed = true;
            controller?.abort();
            unsubscribe();
            options.designer.removeEventListener('mousedown', onDesignerMouseDown, true);
            doc.removeEventListener('keydown', onKeyDown);
            view.removeEventListener('resize', renderPins);
            stopAnnotation();
            root.remove();
            if (!doc.querySelector('.wpa-ai-root'))
                style.remove();
        },
    };
}

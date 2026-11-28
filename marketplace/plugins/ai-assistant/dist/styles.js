export const AI_ASSISTANT_STYLES = `
.wpa-ai-root{position:fixed;inset:0;z-index:2147483646;pointer-events:none;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:var(--pd-text,#303133)}
.wpa-ai-root *{box-sizing:border-box}
.wpa-ai-root [hidden]{display:none!important}
.wpa-ai-launcher{position:absolute;right:18px;top:18px;pointer-events:auto;border:1px solid var(--pd-accent,#165dff);border-radius:999px;background:var(--pd-accent,#165dff);color:#fff;padding:10px 16px;font-size:13px;font-weight:600;box-shadow:0 8px 24px rgba(22,93,255,.24);cursor:pointer}
.wpa-ai-panel{position:absolute;right:16px;top:16px;bottom:16px;width:min(390px,calc(100vw - 32px));display:flex;flex-direction:column;pointer-events:auto;background:var(--pd-surface,#fff);color:var(--pd-text,#303133);border:1px solid var(--pd-border,#dfe3e8);border-radius:14px;box-shadow:0 18px 60px rgba(15,23,42,.22);overflow:hidden;transition:opacity .16s ease,transform .16s ease}
.wpa-ai-panel.is-hidden{opacity:0;transform:translateX(20px);pointer-events:none}
.wpa-ai-head{display:flex;align-items:center;gap:10px;padding:13px 14px;border-bottom:1px solid var(--pd-border-soft,#eceef2);background:var(--pd-surface,#fff)}
.wpa-ai-title{font-size:14px;font-weight:700;flex:1}
.wpa-ai-model{max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--pd-text-muted,#7c8595)}
.wpa-ai-icon-btn{width:28px;height:28px;border:0;border-radius:7px;background:transparent;color:var(--pd-text-muted,#7c8595);cursor:pointer;font-size:16px}
.wpa-ai-icon-btn:hover{background:var(--pd-hover-tint,#f2f4f7);color:var(--pd-text,#303133)}
.wpa-ai-actions{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--pd-border-soft,#eceef2)}
.wpa-ai-btn{border:1px solid var(--pd-border,#dfe3e8);border-radius:8px;background:var(--pd-surface,#fff);color:var(--pd-text,#303133);padding:7px 10px;font-size:12px;cursor:pointer}
.wpa-ai-btn:hover{background:var(--pd-hover-tint,#f2f4f7)}
.wpa-ai-btn.primary{border-color:var(--pd-accent,#165dff);background:var(--pd-accent,#165dff);color:#fff}
.wpa-ai-btn.danger{color:var(--pd-danger,#d03050);border-color:var(--pd-danger-border,#f2c4cd)}
.wpa-ai-btn:disabled{opacity:.5;cursor:not-allowed}
.wpa-ai-annotate.is-active{background:var(--pd-accent-soft,#eaf1ff);border-color:var(--pd-accent,#165dff);color:var(--pd-accent,#165dff)}
.wpa-ai-context-hint{flex:1;text-align:right;font-size:11px;color:var(--pd-text-muted,#7c8595)}
.wpa-ai-annotation-editor{padding:10px 12px;border-bottom:1px solid var(--pd-border-soft,#eceef2);background:var(--pd-accent-soft,#f5f8ff)}
.wpa-ai-annotation-input,.wpa-ai-composer{width:100%;resize:none;border:1px solid var(--pd-border,#dfe3e8);border-radius:8px;background:var(--pd-input-bg,#fff);color:var(--pd-text,#303133);padding:9px 10px;font:inherit;font-size:12px;line-height:1.55;outline:none}
.wpa-ai-annotation-input:focus,.wpa-ai-composer:focus{border-color:var(--pd-accent,#165dff);box-shadow:0 0 0 2px var(--pd-accent-soft,#eaf1ff)}
.wpa-ai-editor-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:8px}
.wpa-ai-annotations{max-height:150px;overflow:auto;padding:8px 10px;border-bottom:1px solid var(--pd-border-soft,#eceef2)}
.wpa-ai-annotation-empty{padding:8px 4px;color:var(--pd-text-muted,#7c8595);font-size:12px}
.wpa-ai-annotation-item{display:flex;align-items:flex-start;gap:8px;padding:8px;border:1px solid var(--pd-border-soft,#eceef2);border-radius:9px;margin-bottom:6px;background:var(--pd-field-bg,#fafbfc)}
.wpa-ai-annotation-main{flex:1;min-width:0}
.wpa-ai-annotation-text{font-size:12px;line-height:1.5;word-break:break-word}
.wpa-ai-annotation-meta{margin-top:3px;font-size:10px;color:var(--pd-text-muted,#7c8595)}
.wpa-ai-annotation-tools{display:flex;gap:2px}
.wpa-ai-annotation-tools .wpa-ai-icon-btn{width:24px;height:24px;font-size:12px}
.wpa-ai-messages{flex:1;overflow:auto;padding:14px 12px;background:var(--pd-field-bg,#f8f9fb)}
.wpa-ai-message{display:flex;margin-bottom:12px}
.wpa-ai-message.user{justify-content:flex-end}
.wpa-ai-message-bubble{max-width:92%;padding:9px 11px;border-radius:11px;font-size:12px;line-height:1.65;white-space:pre-wrap;word-break:break-word;background:var(--pd-surface,#fff);border:1px solid var(--pd-border-soft,#eceef2)}
.wpa-ai-message.user .wpa-ai-message-bubble{background:var(--pd-accent,#165dff);border-color:var(--pd-accent,#165dff);color:#fff}
.wpa-ai-message.error .wpa-ai-message-bubble{background:var(--pd-danger-bg,#fff1f3);border-color:var(--pd-danger-border,#f2c4cd);color:var(--pd-danger,#d03050)}
.wpa-ai-proposal{margin:0 12px 12px;padding:12px;border:1px solid var(--pd-accent,#165dff);border-radius:11px;background:var(--pd-accent-soft,#f5f8ff)}
.wpa-ai-proposal-title{font-size:12px;font-weight:700;margin-bottom:6px}
.wpa-ai-proposal-summary{font-size:12px;line-height:1.55;margin-bottom:8px}
.wpa-ai-diff{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
.wpa-ai-diff span{padding:2px 6px;border-radius:999px;background:var(--pd-surface,#fff);border:1px solid var(--pd-border-soft,#eceef2);font-size:10px;color:var(--pd-text-muted,#7c8595)}
.wpa-ai-proposal-actions{display:flex;justify-content:flex-end;gap:8px}
.wpa-ai-error{margin:0 12px 10px;padding:9px 10px;border-radius:8px;background:var(--pd-danger-bg,#fff1f3);color:var(--pd-danger,#d03050);font-size:11px;line-height:1.5}
.wpa-ai-composer-wrap{padding:10px 12px 12px;border-top:1px solid var(--pd-border-soft,#eceef2);background:var(--pd-surface,#fff)}
.wpa-ai-composer{min-height:64px;max-height:150px}
.wpa-ai-composer-actions{display:flex;align-items:center;justify-content:space-between;margin-top:8px}
.wpa-ai-composer-tip{font-size:10px;color:var(--pd-text-faint,#9aa3b2)}
.wpa-ai-composer-buttons{display:flex;gap:8px}
.wpa-ai-pins{position:absolute;inset:0;pointer-events:none}
.wpa-ai-pin{position:absolute;transform:translate(-50%,-50%);width:26px;height:26px;border:2px solid #fff;border-radius:50% 50% 50% 4px;background:var(--pd-accent,#165dff);color:#fff;box-shadow:0 4px 14px rgba(22,93,255,.35);font-size:11px;font-weight:700;pointer-events:auto;cursor:pointer;padding:0}
.wpa-ai-pin.is-resolved{background:var(--pd-text-muted,#7c8595)}
body.wpa-ai-annotating print-designer{cursor:crosshair}
`;

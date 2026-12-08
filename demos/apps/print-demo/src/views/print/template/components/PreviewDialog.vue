<template>
  <el-dialog
    :model-value="modelValue"
    title="打印预览"
    fullscreen
    destroy-on-close
    @update:model-value="handleVisibleChange"
  >
    <div v-if="modelValue" class="preview-host">
      <PrintHtmlPreview
        ref="previewRef"
        :template-json="templateJson"
        :print-data="printData"
        :base-url="baseUrl"
        @error="handlePreviewError"
      />
    </div>
    <template #footer>
      <el-button @click="handleClose">关闭</el-button>
      <el-dropdown :disabled="exporting" @command="handleExport">
        <el-button :loading="exporting">
          导出<el-icon class="el-icon--right"><arrow-down /></el-icon>
        </el-button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="xlsx" :disabled="exporting">导出 Excel（.xlsx）</el-dropdown-item>
            <el-dropdown-item command="pdf" :disabled="exporting">导出 PDF</el-dropdown-item>
            <el-dropdown-item command="ofd" :disabled="exporting">导出 OFD</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
      <el-button type="primary" @click="handlePrint">打印</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import { ArrowDown } from '@element-plus/icons-vue'
import type { PrintTemplateData } from '@worm-print-platform/core'
import { PrintHtmlPreview } from '@worm-print-platform/canvas/vue3'
import { exportDocument, downloadBlob, ExportPluginError, type ExportFormat } from '@/print/export-plugins'

const props = defineProps<{
  templateJson: Record<string, any>
  printData: Record<string, any>[]
  baseUrl: string
}>()

const modelValue = defineModel<boolean>({ default: false })

const previewRef = ref<InstanceType<typeof PrintHtmlPreview>>()
const exporting = ref(false)

function handleVisibleChange(value: boolean) {
  modelValue.value = value
}

function handleClose() {
  modelValue.value = false
}

function handlePrint() {
  previewRef.value?.print()
}

function handlePreviewError(message: string) {
  ElMessage.error(message || '预览渲染失败')
}

/** 走导出插件链路：同一份模板与数据，按格式交给已注册插件生成文件 */
async function handleExport(format: ExportFormat) {
  if (exporting.value) return
  exporting.value = true
  try {
    const { filename, blob } = await exportDocument(
      format,
      props.templateJson as PrintTemplateData,
      props.printData,
      { baseUrl: props.baseUrl },
    )
    downloadBlob(filename, blob)
    ElMessage.success(`已导出 ${filename}`)
  } catch (e) {
    if (e instanceof ExportPluginError && e.cause) console.error(`[${e.format}] 导出失败`, e.cause)
    ElMessage.error(e instanceof Error ? e.message : '导出失败')
  } finally {
    exporting.value = false
  }
}

function print() {
  handlePrint()
}

defineExpose({ print })
</script>

<style scoped lang="scss">
.preview-host {
  height: calc(100vh - 160px);
  min-height: 400px;
  overflow: auto;
  background: var(--el-fill-color-lighter);
}
</style>

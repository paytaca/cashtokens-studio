<template>
  <canvas ref="canvasEl" class="qr-canvas rounded-borders" :style="canvasStyle" />
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import qrcode from 'qrcode-generator'

const props = withDefaults(
  defineProps<{
    value: string
    size?: number
    margin?: number
  }>(),
  {
    size: 320,
    margin: 2
  }
)

const canvasEl = ref<HTMLCanvasElement | null>(null)
const canvasStyle = computed(() => ({
  width: `${props.size}px`,
  height: `${props.size}px`,
  maxWidth: '100%'
}))

const clear = () => {
  const canvas = canvasEl.value
  if (!canvas) return
  const context = canvas.getContext('2d')
  if (!context) return
  context.clearRect(0, 0, canvas.width, canvas.height)
}

const render = () => {
  const canvas = canvasEl.value
  if (!canvas) return
  if (!props.value) {
    clear()
    return
  }
  try {
    const qr = qrcode(0, 'L')
    qr.addData(props.value)
    qr.make()
    const moduleCount = qr.getModuleCount()
    const pixelRatio = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
    canvas.width = Math.round(props.size * pixelRatio)
    canvas.height = Math.round(props.size * pixelRatio)
    const context = canvas.getContext('2d')
    if (!context) return
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, props.size, props.size)
    const totalModules = moduleCount + props.margin * 2
    const cellSize = props.size / totalModules
    context.fillStyle = '#000000'
    for (let row = 0; row < moduleCount; row++) {
      for (let col = 0; col < moduleCount; col++) {
        if (!qr.isDark(row, col)) continue
        const x = (col + props.margin) * cellSize
        const y = (row + props.margin) * cellSize
        context.fillRect(Math.floor(x), Math.floor(y), Math.ceil(cellSize), Math.ceil(cellSize))
      }
    }
  } catch (error) {
    console.error('Failed to render QR code:', error)
    clear()
  }
}

watch(() => [props.value, props.size, props.margin], render)
onMounted(render)
</script>

<style scoped>
.qr-canvas {
  display: block;
  background: #ffffff;
  flex: none;
}
</style>

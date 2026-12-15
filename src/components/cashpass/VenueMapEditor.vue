<template>
    <div class="venue-map-editor">
        <div ref="canvasRef" class="venue-map-canvas"
            :class="{ 'venue-map-canvas--disabled': disabled, 'venue-map-canvas--selectable': selectable }"
            @click="onCanvasClick">
            <img :src="imageSrc" class="venue-map-image" alt="" draggable="false" />

            <button v-for="seat in seats" :key="seat.id" type="button" class="venue-map-marker"
                :class="{ 'venue-map-marker--selected': seat.id === selectedSeatId }"
                :style="{ left: `${seat.x * 100}%`, top: `${seat.y * 100}%` }" :aria-label="markerLabel(seat)"
                :aria-pressed="selectable ? seat.id === selectedSeatId : undefined" :title="markerLabel(seat)"
                @click.stop="onMarkerClick(seat)">
                {{ seat.seat }}
            </button>
        </div>
    </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { seatToLocation, type VenueSeat } from 'src/core/protocols/cashpass'

const props = defineProps<{
    imageSrc: string
    seats: VenueSeat[]
    disabled?: boolean
    /** Shows the map read-only and emits `select` instead of `edit` when a marker is clicked. */
    selectable?: boolean
    selectedSeatId?: string
}>()

const emit = defineEmits<{
    (event: 'place', position: { x: number; y: number }): void
    (event: 'edit', seat: VenueSeat): void
    (event: 'select', seat: VenueSeat): void
}>()

const canvasRef = ref<HTMLElement>()

const clamp = (value: number) => Math.min(1, Math.max(0, value))

const markerLabel = (seat: VenueSeat) => seatToLocation(seat)

const onMarkerClick = (seat: VenueSeat) => {
    if (props.selectable) {
        emit('select', seat)
        return
    }
    if (props.disabled) return
    emit('edit', seat)
}

const onCanvasClick = (event: MouseEvent) => {
    if (props.disabled || props.selectable || !canvasRef.value) return

    const rect = canvasRef.value.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return

    emit('place', {
        x: clamp((event.clientX - rect.left) / rect.width),
        y: clamp((event.clientY - rect.top) / rect.height),
    })
}
</script>

<style scoped>
.venue-map-editor {
    width: 100%;
    overflow: auto;
}

.venue-map-canvas {
    position: relative;
    display: inline-block;
    max-width: 100%;
    line-height: 0;
    cursor: crosshair;
    border-radius: 8px;
    overflow: hidden;
}

.venue-map-canvas--disabled {
    cursor: default;
}

.venue-map-canvas--selectable {
    cursor: default;
}

.venue-map-image {
    display: block;
    max-width: 100%;
    height: auto;
    user-select: none;
    -webkit-user-drag: none;
}

.venue-map-marker {
    position: absolute;
    transform: translate(-50%, -50%);
    min-width: 28px;
    height: 28px;
    padding: 0 6px;
    border: 1px solid rgba(255, 255, 255, 0.65);
    border-radius: 999px;
    background: rgba(var(--q-primary), 0.9);
    color: #0d0f13;
    font-size: 11px;
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
}

.venue-map-marker:hover,
.venue-map-marker:focus-visible {
    background: #fff;
    outline: 2px solid rgba(var(--q-primary), 0.8);
    outline-offset: 2px;
}

.venue-map-marker--selected,
.venue-map-marker--selected:hover,
.venue-map-marker--selected:focus-visible {
    background: #fff;
    color: #0d0f13;
    outline: 3px solid #ffb74d;
    outline-offset: 2px;
    box-shadow: 0 0 0 4px rgba(255, 183, 77, 0.35);
}
</style>

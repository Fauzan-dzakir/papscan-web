import type { ModelInfo } from '../types'

const BACKBONE: Record<string, string> = { effnet_b0: 'EfficientNet-B0', resnet50: 'ResNet-50', densenet121: 'DenseNet-121' }

/** Nama backbone yang mudah dibaca, mis. effnet_b0 → EfficientNet-B0. */
export const backboneName = (b: string) => BACKBONE[b] ?? b

/** Label arsitektur model aktif, mis. "Ensemble 3 CNN (EfficientNet-B0, ResNet-50, DenseNet-121)". */
export function modelLabel(m?: Pick<ModelInfo, 'name' | 'backbones'> | null) {
  const bs = (m?.backbones ?? []).map(backboneName)
  if (bs.length > 1) return `Ensemble ${bs.length} CNN (${bs.join(', ')})`
  if (bs.length === 1) return `CNN ${bs[0]}`
  return m?.name || 'CNN'
}

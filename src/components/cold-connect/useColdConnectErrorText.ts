import { useI18n } from 'vue-i18n'
import type { ColdConnectUiError } from 'src/composables/useColdConnectWallet'

export const useColdConnectErrorText = () => {
  const { t } = useI18n()
  const translateError = (error: ColdConnectUiError | null | undefined): string => {
    if (!error) return ''
    const key = `coldConnectErrors.${error.code}`
    const translated = t(key)
    return translated === key ? t('coldConnectErrors.unknown_error') : translated
  }
  return { translateError }
}

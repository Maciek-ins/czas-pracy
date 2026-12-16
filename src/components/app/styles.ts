import { PAL } from '@/lib/time'
import { cn } from '@/lib/utils'

/** Nazwy kolorów palety (w kolejności PAL), do podpowiedzi i czytników ekranu. */
const COLOR_NAMES = ['Turkus', 'Fiolet', 'Bursztyn', 'Niebieski', 'Koral', 'Błękit', 'Róż', 'Limonka', 'Magenta', 'Zieleń']
export const colorName = (c: string) => COLOR_NAMES[PAL.indexOf(c)] ?? c
/** Próbka koloru w stylu wykresów: gradient od rozjaśnienia do przyciemnienia. */
export const swatch = (c: string) => `linear-gradient(135deg, color-mix(in oklch, ${c}, white 30%), ${c} 60%, color-mix(in oklch, ${c}, black 18%))`

/** Przycisk w grupie segmentowej (zakładki): aktywny zostaje cyjanowy także po najechaniu, nieaktywny podświetla się delikatnie. */
export const segBtn = cn(
  'rounded-none text-muted-foreground hover:bg-accent hover:text-foreground dark:hover:bg-accent',
  'aria-pressed:cursor-default aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:shadow-[0_0_16px_-2px_var(--glow)]',
  'aria-pressed:hover:bg-primary aria-pressed:hover:text-primary-foreground aria-pressed:dark:hover:bg-primary',
)

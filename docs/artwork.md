# Фон OneCloud Mix

Для баннера на главной странице, экрана знакомства и карточки оформления используется [ruby-wave.png](../src/assets/ruby-wave.png). Способ создания — встроенный режим ImageGen.

## Промпт

Use case: stylized-concept. Asset type: widescreen banner artwork for a premium dark music player. Original 3D artwork full bleed, wide 2.8:1 landscape composition. One enormous organic audio wave of twisting deep translucent ruby red liquid glass cutting into a near black negative space, rising sharply on the right like a sculptural crest. Voluptuous smooth sections and layers of finely ridged glass catching vivid razor thin white and red highlights, real optical distortion, caustics, luminous scarlet depths and black cores, a few tiny floating ruby droplets catching light. Bold crisp, cinematic high-contrast fashion editorial, raytraced studio lighting. Main artwork fills the RIGHT 65%, extending beyond right and bottom edges, peak at 75% x and 50% y. Far left 35% very dark quiet black-cherry gradient with space for future overlay. Must work when vertically cropped. No lettering, no text, no UI, no logo, no equalizer bars, no people, no actual blood, no objects or floor. Black and saturated crimson red only, no purple or orange.

Стеклянные элементы управления используют отдельный SVG-фильтр с картой преломления в [GlassLens.tsx](../src/renderer/components/GlassLens.tsx).

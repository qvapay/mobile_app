# Sistema de diseño de la app

Espejo del sistema de la web (`qpweb app/(static)/brand/design` + `app/globals.css`). La regla madre
es la misma: **un patrón que aparece más de dos veces es un componente**. Antes de pintar una
tarjeta, una fila, un aviso o un modal a mano, mira la tabla de componentes.

`node scripts/check-design-tokens.mjs` lo vigila en CI (ver «Guardarraíl»).

## Uso

```tsx
const { theme } = useTheme()
const textStyles = useTextStyles(theme)           // memoizados por tema
const containerStyles = useContainerStyles(theme)
```

Fuera de un componente (tests, módulos puros): `createTextStyles(theme)` / `createContainerStyles(theme)`.

## Tokens (`theme/themeTokens.ts`)

### Color

| Token | Claro | Oscuro | Para |
|---|---|---|---|
| `background` | `#F2F3F7` | `#0E0E1C` | página |
| `surface` | `#FFFFFF` | `#1E2039` | tarjetas, modales |
| `elevation` | `#E8EAF0` | `#242745` | bloque apagado, pozo de un segmentado, pulsado |
| `line` | `#E0E3E9` | `#2C2F4F` | hairline de tarjetas y separadores |
| `lineStrong` | `#C4C9D2` | `#3B3F66` | contorno de campo, chip en reposo, botón `secondary` |
| `primaryText` / `secondaryText` / `tertiaryText` | `#101828` / `#4A5565` / `#5D6573` | | texto; en claro, secundario a 7,5:1 y terciario a 5,3:1 sobre la página |
| `goldText` | `#8B6914` | `#FFD700` | tinta del dorado GOLD (el relleno `gold` no se lee sobre blanco) |
| `primary` | `#6759EF` | `#6759EF` | RELLENO de marca (botones, chip sólido) |
| `primaryInk` | `#4D40DA` | `#A8A1F8` | TINTA de marca (enlaces, kicker, chip encendido) |
| `successText` / `dangerText` / `warningText` / `infoText` | | | tinta de estado |
| `successFill` / `danger` / `warning` / `info` | | | relleno de estado |

**Relleno ≠ tinta.** `primary`, `success`, `danger`, `warning` son fondos: como texto sobre la página
no llegan al 4,5:1. El texto va con `primaryInk`, `successText`, `dangerText`, `warningText`.

**Tintes:** nunca `color + '20'`. `tint(theme, tone)` da el fondo suave del tono (13 % en claro,
16 % en oscuro) y `tint(theme, tone, 'ring')` su anillo. `toneInk` y `toneFill` dan la tinta y el
relleno. Tonos: `primary | info | success | warning | danger | neutral`.

**Estados:** el color de un estado sale SIEMPRE de `helpers/statusTone.ts` (espejo de
`lib/status-tone.ts` de la web): pendiente = ámbar, abierto/procesando = azul, revisión = morado,
pagado = verde, fallido/cancelado = rojo. Se pinta con `QPStatusBadge`.

### Escala

- **Espacio:** `xs 4 · sm 8 · smd 12 · md 16 · mdl 20 · lg 24 · xl 32 · xxl 48`. Ningún padding,
  margin ni gap fuera de ella.
- **Radio:** `badge 6 · control 8 · card 12 · modal 16 · full`. Los **botones** son la excepción:
  squircle (`borderCurve: 'continuous'`) proporcional a la altura (56 → 16, 48 → 14, 40 → 12,
  32 → 10). El squircle es solo de botones.
- **Altura de control:** `xs 28 · sm 32 · md 40 · lg 48 · xl 56`. Un botón y el campo de al lado
  comparten altura.
- **Sombra:** solo lo que FLOTA (`shadow.pop` menús y toasts, `shadow.modal` modales y hojas), y
  siempre neutra. Lo apoyado en la página lleva línea (en claro) y ninguna sombra.
- **Tipografía:** la escala de `theme.typography.fontSize` (sigue al ajuste de Fuente). Ningún
  `fontWeight` encima de Rubik: el peso es la familia (`medium`, `semiBold`). Bold/black solo en
  héroes numéricos. `textStyles.kicker` es el único texto en mayúsculas. Cifras en filas y tablas
  con `fontVariant: ['tabular-nums']` (`textStyles.figure`).

### Dark

Las tarjetas no llevan borde en oscuro (`surfaceCard(theme)` y `containerStyles.card` ya lo hacen).
Los campos son el neutro opuesto a su anfitrión (`useFieldFill`, `ui/SurfaceContext`).

## Iconos

`ui/particles/QPIcon` (Lineicons outlined, MIT) con los nombres de siempre (`name="wallet"`,
`name="copy"`): el mapa está en `ui/icons/map.ts` y `IconName` no deja compilar un nombre que no
existe. **Todo sale de la librería**, sin glifos dibujados a mano: donde Lineicons libre no tiene
el concepto exacto se usa el más cercano de la propia librería (como la web: info =
`QuestionMarkCircle`, aviso = `Bell1`, hora = `Alarm1`, QR = `DashboardSquare1`, ocultar =
`Locked2`, huella/biometría = `TargetUser`, retroceso = `ShiftLeft`).

- Añadir un icono: entrada en `ICON_MAP` → `LINEICONS_DIST=… node scripts/icons-generate.mjs`
  (o con el paquete en `node_modules`). `npm run icons:check` falla si `glyphs.ts` no está al día
  o si el mapa pide algo que no es un nombre de Lineicons.
- Un radio no es un icono: `QPRadio`.
- Solo línea. Excepciones: logos de marca y la estrella rellena de valoración (`star-solid`).
- **Sin emojis como icono** (las banderas son datos y se quedan).
- Tamaños: 14 dentro de texto pequeño, 16 en filas, 20 por defecto, 24 en cabeceras.

## Componentes

| Necesito | Uso | No |
|---|---|---|
| Tarjeta | `QPCard` (`title`, `icon`, `aside`, `tone="muted" \| "dashed"`, `flush`, `onPress`) | `View` con `backgroundColor: surface` + radio a mano |
| Fila etiqueta/valor | `QPKeyValueRow` (`copy` + `copyMessage`, `onPress` (chevron), `icon`, `address`, `mono`, `total`, `strongLabel`, `last`, `tone`) | `Row`/`DetailRow`/`SummaryRow` locales, separadores a mano |
| Aviso que hay que leer | `QPNotice` (`tone` `info \| neutral \| success \| warning \| danger`, `title`, `size="sm"`, `action`); `neutral` = nota gris que no alarma | caja tintada con icono a mano |
| Invitación tocable (KYC, push, CIP…) | `QPCtaCard` (`trailingIcon`, `onDismiss`) | |
| Vacío / error de carga | `QPEmptyState` (`onRetry`, `stretchAction`) | emoji grande, círculo de color detrás |
| Estado | `QPStatusBadge status=… label=…` (`accessibilityLabel` propio si hace falta) | color por `switch` en la pantalla |
| Etiqueta | `QPBadge` | |
| Filtro / chip | `QPChip` (`selected`, `count`, `leading` (logo), `trailingIcon`, `unavailable` = tachado) | `Chip`/`pill` locales |
| Conmutador / pestañas | `QPSegmented` (`variant="pill" \| "underline"`); dos lados con color (compra/venta, PIN/OTP): `QPSwitch` | tabs a mano |
| Casilla | `QPCheckbox` (presentacional: la fila lleva el toque y `accessibilityRole="checkbox"`) | |
| Opción única | `QPRadio selected` (presentacional: la fila lleva el toque y `accessibilityRole="radio"`) | `circle`/`circle-dot` como icono |
| Botón | `QPButton` `variant` `primary \| secondary \| soft \| ghost \| danger \| dangerOutline \| success`, `size` `sm \| md \| lg \| xl`; `hold` en el botón FINAL de una operación de dinero (mantener ~1,2 s: se rellena y vibra; reglas en `ui/holdToConfirm.ts`) | `textStyle` para cambiar colores; un toque que mueve dinero |
| Botón de icono | `QPIconButton` (`label` obligatorio; `size` en px: `28 \| 32 \| 40 \| 56`) | |
| Modal centrado | `QPDialog` (siempre pasa por `useModalGate`; `iconNode`, `showClose`, `onDismissed`) | `<Modal>` + overlay + tarjeta a mano |
| Confirmar una acción | `QPConfirmDialog` (`tone="danger"` si es irreversible) | `Alert.alert` en dinero |
| Hoja inferior | `QPSheet` | |
| Fila de un menú ⋯ | `QPMenuRow` (`tone` `neutral \| primary \| danger`) | `width` en `QPIcon` para separar: centra el dibujo y se come el hueco; el espacio va en el `gap` de la fila |
| QR | `QPQRCode` | `QRCodeStyled` con sus casts |
| Resultado (enviado, verificado) | `QPResultHero` (círculo de 64; `iconNode` para FaceIDIcon) | círculos de 80–100 con halo |
| Beneficios / pasos | `QPBulletList` (`color` de marca), `QPStepList` | «•» a mano, `Step` locales |
| Cantidad | `QPQuantityStepper` | |
| Cabecera de sección | `QPSectionHeader` (`kicker`, `hint`, `action`, `variant="kicker"` para grupos de ajustes) | `sectionTitle` locales |
| Esqueleto de lista | `QPSkeletonList` | `[0..n].map(QPSkeleton)` |
| Campo | `QPInput`, `QPCodeInput`, `QPAmountCard`, `QPPhoneInput` | |
| Elegir de una lista (provincia, municipio…) | `QPSelectField` (aspecto de `QPInput`) + `OptionPickerModal` (`searchable`) | `Pressable` con chevron a mano |

## Fuera el «slop»

- Sin degradados decorativos. Se quedan los funcionales: scrim de portadas, fundido de la barra
  de pestañas de cristal, velo aurora del cargando y halo VIP del avatar.
- Sin sombras de color, sin brillos, sin círculos de icono gigantes.
- Ningún radio fuera de la escala.
- Títulos y etiquetas sin dos puntos al final.
- Un solo botón `primary` por pantalla; el resto `secondary` o `ghost`.
- Copy directo: sin «¡Increíble!», sin signos de exclamación en estados normales.

## Guardarraíl

`scripts/check-design-tokens.mjs` falla ante: `fontWeight` junto a una familia Rubik, un
`borderRadius` numérico fuera de `6/8/10/12/14/16/999` (y las medias de su caja), tintes
`color + 'XX'`, imports de `@react-native-vector-icons/*`, emojis en el código de UI y un
`entering` de Reanimated que no mire `useReducedMotion` (`entering={reducedMotion ? undefined : …}`
o `makeStepEnter`): con las animaciones de Android quitadas la vista puede quedarse invisible. Arranca
con una línea base (`scripts/design-tokens-baseline.json`) que solo puede bajar:
`node scripts/check-design-tokens.mjs --update` la reescribe cuando se limpia algo.

# Evaluación de la extracción asistida — CMO Coagulopatías Congénitas

Servicio de Farmacia · Hospital Universitario de Valme · Consultas Externas · Creado por Ramón Morillo · diciembre 2026.
Autoría y referencias del modelo (SEFH, adaptación del modelo CMO) sin cambios. Estado: **propuesta pendiente de revisión; no publicada ni fusionada**.

## 1. Qué se ha cambiado y qué no

| Elemento | Estado |
|---|---|
| `src/domain/scoring.ts`, `src/data/stratificationModel.ts`, `src/data/interventions.ts`, `src/domain/hce.ts` | **Sin modificar** (huella SHA-256 en `tests/fixtures/clinical-files.sha256.json`, test existente). `hce.ts` (extractor anterior) se conserva como referencia «antes». |
| `src/domain/extractor-adapter.ts` (nuevo) | Adaptador declarativo: las variables del modelo (las de selección múltiple, por opción), la regla de terapia génica/avanzada y la patología. |
| `src/domain/extractor-eval.ts`, `src/domain/extractor-adapter.test.ts`, `tests/extractor-regression.test.mjs`, `tests/fixtures/` | Evaluación reproducible (`npm run eval:extractor`), instantánea del motor original y pruebas. |
| `src/cmo-ds/` | Copia fijada del Design System 0.4.0 (`cmo-ds-sync`, manifiesto SHA-256; `--check` íntegro) + declaraciones de tipos mínimas (`*.d.ts`). `index.html`: `designSystem: 0.4.0`. |

## 2. Matriz de cobertura (variable → tratamiento)

Resolución: **E** extraíble si consta de forma expresa; **D** derivable (propuesta ámbar). Todo valor es una **propuesta pendiente de validación profesional**; sin porcentajes de confianza.

| Variable (puntos del modelo) | Res. | Criterio aplicado |
|---|---|---|
| Patología (no puntúa; determina variables aplicables) | E | Hemofilia A / B / EVW expresas; «hemofilia» sin tipo → revisión; patología de familiares no cuenta. |
| 1 Edad (1–2) | E | Edad expresa → tramo 18–50 / >50. Menor de 18 → revisión (el modelo es solo adulto). |
| 2 Obesidad (1) | E | IMC ≥30 (corte del modelo), «obesidad» expresa. Sobrepeso → revisión. |
| 3 Inhibidores (3) | E | Presencia expresa / «sin inhibidores» / «negativos». Antecedente o erradicados → revisión. Títulos (UB): el corte no está en el modelo → revisión [PENDIENTE]. |
| 4 Dolor (0–3) | E | Sin dolor / leve-moderado / persistente-crónico / agudo por hemartrosis. EVA numérica → revisión (sin cortes en el modelo). |
| 5 Salud articular (3) | E | Artropatía, contracturas, prótesis, deformidad. Artrosis o HJHS → revisión. |
| 6 Tipo de hemorragia (0–3) | E | Ingreso / manejo ambulatorio / sin hemorragias. (Documentado: el modelo puntúa 3 al manejo ambulatorio y 2 al ingreso.) |
| 7 Gravedad hemofilia (0–3) | E | Adjetivo expreso o actividad FVIII/FIX con los cortes del modelo (<1 %, 1–5 %, >5 y <40 %). |
| 8 Gravedad EVW (0–3) | E | Tipo 1 / 2 / 3. |
| 9 Hemorragias (4) | E | «>2 espontáneas/año que requirieron tratamiento» (corte del modelo). ABR o recuentos sin precisar → revisión. |
| 10 Comorbilidades / patología articular degenerativa (1 / 2) | E | Comorbilidad «relevante» expresa; enfermedades concretas → revisión (el modelo no las lista) [PENDIENTE]. Artrosis → degenerativa. |
| 11 Problemas psicológicos (3) | E | Término general; ansiedad/depresión (antecedente o negación puntual → revisión). |
| 12 Vía de administración (0–2) | D | Vía expresa → firme; inferida de fármacos nombrados (factor IV, agentes subcutáneos) → solo ámbar [PENDIENTE: revisión por farmacéutico de hospital]. |
| 13 Cambios desde última dispensación (0–3) | E | Firme solo si se refiere la última dispensación; si no, revisión. |
| 14 Dispensación domiciliaria (1) | E | Entrega/dispensación a domicilio / presencial. |
| 15 Profilaxis (3) | E | Profilaxis expresa; solo a demanda → No; suspendida/planificada/negación cercana → revisión. |
| 16 Falta de adherencia (4) | E | Expresiones; porcentajes/PDC → revisión (sin corte en el modelo). |
| 17 Entorno socioeconómico (3) | E | Sin apoyo, aislamiento, dependencia severa, vulnerabilidad. «Vive solo» → revisión. |
| 18 Estilo de vida (1 / 2) | E | Actividad intensa; factores de riesgo cardiovascular (HTA, dislipemia, tabaquismo activo, diabetes). Exfumador → revisión. |
| 19 Acceso (2) | E | Dificultades expresas. Distancia en km / ruralidad → revisión (sin corte en el modelo). |
| 20 Conocimiento limitado (3) | E | Limitado / buen conocimiento. |
| 21 Transición (4) | E | Transición pediátrico-adulto expresa; «procedente de pediatría» → revisión. |
| 22 Calidad de vida (1; opcional) | E | «Baja/buena calidad de vida»; puntuaciones de cuestionarios → revisión (sin corte). |
| Terapia génica/avanzada (regla obligatoria: Prioridad 1) | E | **Firme solo si consta que se ha recibido.** Candidatura, valoración, «se plantea», negación del candidato o mención aislada → revisión. |

## 3. Resultados en el banco sintético

Banco: 36 casos inventados (12 dev + 24 eval) redactados por el desarrollo, 26 variables por caso. «Firme» = verde con valor; «revisión» = ámbar/rojo o solo contexto excluido; «ninguno» = gris. Al extractor anterior se le da la patología de la referencia (como si el usuario ya la hubiera seleccionado), lo que le favorece.

| Conjunto | Versión | Sensibilidad | VPP | F1 | FN | FP | Firmes correctas/esperadas | Firmes indebidas | Valor erróneo | Errores puntuación | Prioridad sobreestimada | ms/caso |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Dev (12) | extractor anterior (hce.ts) | 51.6 % (33/64) | 100.0 % | 68.0 | 31 | 0 | 25/49 | 7 | 0 | 7 | 1 | 0.91 |
| Dev (12) | CMO Clinical Extractor | 100.0 % (64/64) | 100.0 % | 100.0 | 0 | 0 | 48/49 | 0 | 0 | 0 | 0 | 6.65 |
| Eval (24) | extractor anterior (hce.ts) | 54.5 % (67/123) | 97.1 % | 69.8 | 56 | 2 | 58/107 | 9 | 1 | 10 | 1 | 0.24 |
| Eval (24) | CMO Clinical Extractor | 96.7 % (119/123) | 98.3 % | 97.5 | 4 | 2 | 101/107 | 0 | 0 | 0 | 0 | 1.48 |
| Total (36) | extractor anterior (hce.ts) | 53.5 % (100/187) | 98.0 % | 69.2 | 87 | 2 | 83/156 | 16 | 1 | 17 | 2 | 0.11 |
| Total (36) | CMO Clinical Extractor | 97.9 % (183/187) | 98.9 % | 98.4 | 4 | 2 | 149/156 | 0 | 0 | 0 | 0 | 1.55 |

Datos objetivos:
- El extractor anterior propone firmes sin respaldo en 16 ocasiones, 1 valor erróneo, 17 errores de puntuación y 2 casos con prioridad sobreestimada. Casos relevantes verificados: «candidato a terapia génica» / «se plantea terapia génica» → terapia génica «Sí» (activa la regla obligatoria de Prioridad 1) en D10 y E14; «inhibidores negativos» → inhibidores «Sí» (E03); «madre con depresión» → problema psicológico del paciente (D04).
- El adaptador nuevo: 0 firmes indebidas, 0 errores de puntuación, 0 sobreestimaciones de prioridad. 4 falsos negativos (todos en el caso en inglés E05: no es objetivo de la herramienta) y 2 falsos positivos en sentido de revisión (E05: vía inferida de «factor VIII»; E06: artrosis de la madre genera una propuesta de revisión de salud articular).

Primera ejecución completa (antes de las correcciones declaradas abajo), eval (24): sensibilidad 95,1 %, VPP 95,1 %, 1 valor erróneo y 1 error de puntuación (E24), 0 firmes indebidas.

**Correcciones posteriores a ver los resultados (declaradas; la referencia no se tocó):**
1. dev D03: la vía se derivaba de «frente a FIX» → se excluye «FVIII/FIX» tras «frente a/actividad de/niveles de…» y seguidos de cifras.
2. eval E24 (**valor erróneo**): en «sin inhibidores, en profilaxis…» el núcleo extiende la negación por la enumeración y el adaptador proponía profilaxis «No» (habría **infraestimado** 3 puntos). Mitigación: con negación cercana la profilaxis va a revisión y «No» solo con negación directa («sin profilaxis», «no recibe profilaxis»).
3. eval E15 y E17: faltaban dos variantes de redacción («calidad de vida buena», «dispensación hospitalaria presencial»), añadidas.

Interpretación y cautelas:
1. **No es una validación clínica.** Textos y referencia los ha escrito el mismo equipo que las reglas (riesgo de sesgo y de sobreajuste a mi redacción). Los resultados casi perfectos reflejan esa circularidad, no el rendimiento esperable con notas reales; los casos eval se redactaron a continuación de los dev y se corrigió el adaptador tras verlos (arriba).
2. Tiempo (ms/caso) medido en Node, sin red; no extrapola a navegadores.
3. Una afirmación firme junto a una pista de revisión de la misma variable en otra frase deja la variable en ámbar por diseño.

## 4. Regresión de la puntuación

- `tests/fixtures/calc-snapshot.json`: puntuación y prioridad de las respuestas de referencia calculadas con `determineFinalPriority` original; `tests/extractor-regression.test.mjs` las recalcula.
- `toAnswers()` solo traduce los valores del extractor a respuestas del modelo; no reimplementa pesos ni cortes. La regla obligatoria (terapia génica → Prioridad 1) se comprueba contra el motor.
- Huella SHA-256 de `scoring.ts`, modelo, intervenciones y `hce.ts`: sin cambios.
- Incertidumbre (`withCase`): algoritmo original sobre el dominio de opciones del modelo. Con muchas variables pendientes el espacio supera el límite del algoritmo y el resultado se declara **no fiable** (no se presenta como definitivo).

## 5. Observaciones metodológicas (documentadas, NO corregidas)

1. Tipo de hemorragia: el manejo ambulatorio/domiciliario puntúa 3 y el ingreso hospitalario 2 (invertido respecto a lo esperable clínicamente; el modelo lo indica como puntuación original).
2. «Comorbilidades relevantes», «dificultades de acceso», «entorno desfavorable», «adherencia subóptima» y «calidad de vida baja» sin criterio operativo (listado o corte).
3. «Vía de administración»: SC sola cae en «Otras/no aplicable» (0 puntos) aunque la persona use también factor IV a demanda.
4. La terapia génica/avanzada es una regla en `scoring.ts` sin variable en el modelo.
5. Calidad de vida: no formó parte del pretest de los puntos de corte.
6. Extractor anterior (`hce.ts`): una mención a terapia génica (incluida la candidatura) se propone como recibida; negaciones tipo «negativos» no se interpretan; sin distinción de familiares ni de ventanas temporales.
7. **Núcleo común (hub), pendiente de decidir:** el alcance de la negación en enumeraciones («sin X, en profilaxis…») puede abarcar elementos afirmados. Está mitigado solo para profilaxis; conviene revisar todas las reglas con negación → «No» y valorar un ajuste del núcleo (afecta a todas las herramientas).

## 6. Limitaciones y pendientes

- Idioma: español (el caso en inglés se cuenta como fallo).
- Diccionario de fármacos y listados: [PENDIENTE: revisión por farmacéutico de hospital].
- No se ha integrado el panel «Extracción asistida de información clínica» (confirmar / corregir / rechazar / localizar / deshacer) en `App.tsx`: `hce.ts` está fijado por hash y el punto de enlace debe decidirse con el autor [PENDIENTE: decisión].
- Validación clínica prospectiva con notas reales desidentificadas: [PENDIENTE: propuesta en el informe consolidado].
- Privacidad: procesamiento local; sin red, sin almacenamiento persistente del texto, sin consola ni reloj en el adaptador (test estático). Aviso de uso de datos desidentificados [PENDIENTE: integración en la interfaz].

## Interfaz: panel «Extracción asistida de información clínica»
Integrado con el componente común del DS (`src/cmo-ds/cmo-extractor-panel.js` + `.css`, clases `.cmo-xp*`, sin `!important`) sobre el adaptador de esta herramienta. Se monta en el paso «HCE» mediante un componente React (`ExtractorHost`, `useEffect` + ref). Confirmar/corregir escribe en `answers`/`sources` como una respuesta manual (`scoring.ts` no cambia); las variables de selección múltiple (comorbilidades, estilo de vida) se traducen con la misma correspondencia que `toAnswers`. El texto pegado ya no entra en el estado de la evaluación (`hce`/`suggestions` quedan vacíos y los componentes de sugerencia antiguos se han retirado; `domain/hce.ts` se conserva como línea base de las comparaciones). El panel muestra todas las variables del extractor aunque alguna no aplique a la patología elegida (el motor las ignora); **[PENDIENTE]** filtrarlas por patología.
- Confirmar / corregir / rechazar / deshacer / limpiar; icono + texto de estado (✔ ⚠ ✖ ○, sin porcentajes); evidencia con la expresión localizada; «Pregunta sugerida» por variable no firme; entrevista farmacéutica sugerida (reglas locales); análisis de incertidumbre con el algoritmo ORIGINAL (si no es fiable, lo dice).
- Nunca sobrescribe un dato manual sin confirmación explícita; la confirmación en bloque solo incorpora propuestas explícitas ya revisadas; manuales y derivadas nunca son confirmables en bloque.
- El texto pegado se borra al analizar y no se guarda; el contenido dinámico se escapa. **[PENDIENTE]** evaluación de usabilidad con farmacéuticos.

// Adaptador CMO Coagulopatías para el CMO Clinical Extractor (núcleo común, DS 0.4.0, src/cmo-ds/).
// Propone valores de las 22 variables del modelo (stratificationModel.ts) + la regla de terapia génica/avanzada + la patología.
// NO asigna puntos, cortes ni reglas: el único motor es determineFinalPriority()/calculateScore() de scoring.ts (sin cambios).
// La ausencia de información NUNCA se propone como «No». Solo se aplican cortes que define el propio modelo
// (IMC ≥30; actividad FVIII/FIX <1 %, 1–5 %, >5 y <40 %; >2 hemorragias espontáneas/año). Sin definición en el modelo → revisión [PENDIENTE].
// Alcance de idioma: español. El texto de familiares nunca se atribuye al paciente (lo gestiona el núcleo).
import {evidenceOf, contextOf as coreContextOf} from '../cmo-ds/cmo-extractor-core.js';
import {MODEL, applicableVariables, type Pathology} from '../data/stratificationModel';
import type {Answers} from './scoring';

export const ADAPTER_VERSION = '1.0.0';
const NUM_WORDS: Record<string, number> = {un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, ningun: 0, ninguno: 0, ninguna: 0, cero: 0};
const NUM = '(\\d+|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|cero|ningun|ninguno|ninguna)';
const toNumber = (s: any): number | null => { if (s == null) return null; const k = String(s).trim(); if (k in NUM_WORDS) return NUM_WORDS[k]; const n = Number(k.replace(',', '.')); return Number.isFinite(n) ? n : null; };
const sentenceText = (doc: any, i: number): string => { const s = doc.sentenceAt(i); return doc.t.slice(s.start, s.end); };
const fn = (f: (m: RegExpMatchArray, doc: any, opts: any, s: string) => any) => (m: RegExpMatchArray, doc: any, opts: any) => f(m, doc, opts, sentenceText(doc, m.index as number));
const rev = (reason: string, value: any = null) => ({review: true, value, reason});
const ok = (value: any, reason: string) => ({value, reason});

const AGE_UNIT = '(anos|ano)';
const AGE_RE = new RegExp('(?:\\b(?:paciente|varon|mujer|hombre|adulto|adulta)\\s*,?\\s*(?:de|con)\\s+' + NUM + '\\s*' + AGE_UNIT + '(?!\\s*(?:de evolucion|de seguimiento|de tratamiento|desde|tras|despues|con (?:el )?diagnostico))|\\bedad\\s*(?:de|:|=)?\\s*' + NUM + '\\s*' + AGE_UNIT + '|\\b' + NUM + '\\s*' + AGE_UNIT + '\\s+de\\s+edad\\b|^\\s*' + NUM + '\\s*anos\\s*[,.;]|\\b(?:varon|mujer|paciente)\\s*,\\s*' + NUM + '\\s*' + AGE_UNIT + '\\b(?!\\s*(?:de evolucion|desde))|\\b(?:varon|mujer|pac)\\.?\\s+' + NUM + '\\s*' + AGE_UNIT + '\\b(?!\\s*(?:de evolucion|desde|de seguimiento)))');
function ageValue(m: RegExpMatchArray) { const g = m.slice(1).filter((x) => x !== undefined); return toNumber(g[0]); }

const DONE_REF = /desde la ultima (?:dispensacion|visita|revision|consulta)|en la ultima (?:dispensacion|visita)|tras la ultima dispensacion/;
const ADV = /\b(?:terapia (?:genica|avanzada)|terapias avanzadas|etranacogene(?: dezaparvovec)?|hemgenix|valoctocogene(?: roxaparvovec)?|roctavian|fidanacogene(?: elaparvovec)?|beqvez)\b/;
const IV_AGENT = /\b(?:(?<!(?:frente a|contra|anti-?|actividad de|niveles? de|deficit de|deficiencia de)\s)(?:factor (?:viii|ix|vii)|fviii|fix)(?!(?::c)?\s*(?:basal|residual)?\s*(?:<|>|=|\d|de \d))|octocog\w*|turoctocog\w*|damoctocog\w*|rurioctocog\w*|lonoctocog\w*|simoctocog\w*|efmoroctocog\w*|nonacog\w*|eftrenonacog\w*|albutrepenonacog\w*|eptacog\w*|concentrado de factor|concentrado de fvw|wilate|haemate|humate)\b/;
const SC_AGENT = /\b(?:emicizumab|hemlibra|concizumab|alhemo|marstacimab|hympavzi|fitusiran|qfitlia)\b/;
const ROUTE_EXPLICIT = /\b(?:intravenos\w*|subcutane\w*|endovenos\w*|via iv|via sc|iv|sc|oral|intramuscular)\b/;

const RULES: Record<string, any[]> = {
  pathology: [
    {id: 'pathology.1', description: 'Hemofilia A', whenNegated: 'review', re: /\bhemofilia\s*(?:tipo\s*)?a\b|\bhemofilia a\b/, value: 'ha'},
    {id: 'pathology.2', description: 'Hemofilia B', whenNegated: 'review', re: /\bhemofilia\s*(?:tipo\s*)?b\b/, value: 'hb'},
    {id: 'pathology.3', description: 'Enfermedad de von Willebrand', whenNegated: 'review', re: /\b(?:enfermedad de von willebrand|von willebrand|evw|vwd)\b/, value: 'vw'},
    {id: 'pathology.4', ignoreNegation: true, description: 'Hemofilia sin tipo (A/B)', re: /\bhemofilia\b(?!\s*(?:tipo\s*)?[ab]\b)/, exclude: /hemofilia\s*(?:tipo\s*)?[ab]\b/, reviewOnly: true}],
  age: [{id: 'age.1', ignoreNegation: true, description: 'Edad explícita (el modelo solo admite ≥18 años)', re: AGE_RE,
    value: (m: RegExpMatchArray) => { const y = ageValue(m); if (y === null || y > 120) return rev('Edad fuera de rango plausible'); if (y < 18) return rev(`Edad ${y} años: el modelo es exclusivo para población adulta (≥18)`); return ok(y <= 50 ? '18-50' : 'over50', `Edad ${y} años (tramos del modelo: 18–50 / >50)`); }}],
  obesity: [
    {id: 'obesity.1', ignoreNegation: true, description: 'IMC numérico (corte del modelo: ≥30 kg/m²)', re: /\b(?:imc|indice de masa corporal)\s*(?:de|:|=)?\s*(\d{2}(?:[.,]\d+)?)/,
      value: (m: RegExpMatchArray) => { const n = toNumber(m[1]); if (n === null || n < 10 || n > 90) return undefined; return ok(n >= 30 ? 'yes' : 'no', `IMC ${n} (corte del modelo: ≥30)`); }},
    {id: 'obesity.2', description: 'Obesidad declarada', whenNegated: 'no', re: /\b(?:obesidad|obes[oa])\b/, exclude: /\b(?:obesidad|obes[oa])\b[^.;]{0,15}\b(?:familiar|madre|padre)\b/, value: 'yes'},
    {id: 'obesity.3', ignoreNegation: true, description: 'Normopeso', re: /\b(?:normopeso|peso normal|peso adecuado)\b/, value: 'no'},
    {id: 'obesity.4', ignoreNegation: true, description: 'Sobrepeso: no alcanza por sí solo el corte del modelo', re: /\bsobrepeso\b/, exclude: /\b(?:obesidad|obes[oa]|imc)\b/, reviewOnly: true}],
  inhibitors: [
    {id: 'inhibitors.1', description: 'Inhibidores presentes', whenNegated: 'no', whenHistorical: 'review', whenResolved: 'review', re: /\binhibidor(?:es)?\b/, exclude: /\b(?:negativ\w+|ausencia de|erradicad\w+|indetectable\w*|resuelt\w+|antecedentes? de inhibidor\w*|historia de inhibidor\w*|inhibidores? previos?)\b/, value: 'yes'},
    {id: 'inhibitors.4', ignoreNegation: true, ignoreTemporal: true, description: 'Inhibidores previos/erradicados: confirmar si hay inhibidores actualmente', re: /\b(?:inhibidor(?:es)? (?:erradicad\w+|resuelt\w+|previos?)|antecedentes? de inhibidor\w*|historia de inhibidor\w*|inhibidor(?:es)?[^.;]{0,20}erradicad\w+)\b/, reviewOnly: true},
    {id: 'inhibitors.2', ignoreNegation: true, description: 'Sin inhibidores / inhibidores negativos', re: /\b(?:sin inhibidores?|no (?:presenta|tiene|desarrolla) inhibidores?|ausencia de inhibidores?|inhibidores? negativ[oa]s?|inhibidor (?:no detectable|indetectable))\b/, value: 'no'},
    {id: 'inhibitors.3', ignoreNegation: true, description: 'Título de inhibidor: el corte de positividad no está en el modelo [PENDIENTE]', re: /\binhibidor[^.;]{0,25}?\d+(?:[.,]\d+)?\s*(?:ub|bu)\b/, exclude: /\b(?:positiv|presente|con inhibidor|desarroll|erradicad|negativ|sin inhibidor)\w*/, reviewOnly: true}],
  pain: [
    {id: 'pain.1', ignoreNegation: true, description: 'Sin dolor relevante', re: /\b(?:sin dolor(?: relevante)?|no refiere dolor|niega dolor|ausencia de dolor|dolor ausente|indoloro)\b/, value: 'none'},
    {id: 'pain.2', whenResolved: 'review', description: 'Dolor agudo por hemartrosis/hematoma', re: /\bdolor agudo\b[^.;]{0,60}\b(?:hemartrosis|hematoma|hemorragia)|\b(?:hemartrosis|hematoma|hemorragia)\b[^.;]{0,60}\bdolor agudo/, value: 'acute'},
    {id: 'pain.3', description: 'Dolor persistente/crónico por daño articular', re: /\bdolor\b[^.;]{0,50}\b(?:persistente|cronico)\b|\b(?:persistente|cronico)\b[^.;]{0,30}\bdolor\b|\bdolor articular cronico\b/, value: 'chronic'},
    {id: 'pain.4', description: 'Dolor leve/moderado', re: /\bdolor\b[^.;]{0,25}\b(?:leve|moderad[oa])\b/, value: 'mild'},
    {id: 'pain.5', ignoreNegation: true, description: 'Escala numérica/visual: el modelo no define cortes [PENDIENTE]', re: /\b(?:eva|escala visual analogica|nrs)\b[^.;\d]{0,15}\d+/, reviewOnly: true},
    {id: 'pain.6', description: 'Dolor sin caracterizar', re: /\bdolor\b/, exclude: /\b(?:sin dolor|no refiere dolor|niega dolor|ausencia de dolor|agudo|cronico|persistente|leve|moderad[oa]|eva|indoloro|dolor ausente)\b/, reviewOnly: true}],
  joint_health: [
    {id: 'joint_health.1', description: 'Artropatía / afectación articular (término general)', whenNegated: 'no', re: /\b(?:artropatia(?: hemofilica| cronica)?|afectacion articular|dano articular|sinovitis cronica|articulacion(?:es)? diana)\b/, exclude: /artropatia degenerativa/, value: 'yes'},
    {id: 'joint_health.2', description: 'Contracturas, deformidad, prótesis articular o discapacidad articular', whenNegated: 'review', re: /\b(?:contracturas?|deformidad(?:es)?(?: articular(?:es)?)?|protesis (?:total )?(?:de )?(?:rodilla|cadera|tobillo|hombro|articular)|discapacidad articular)\b/, value: 'yes'},
    {id: 'joint_health.3', ignoreNegation: true, description: 'Sin daño articular', re: /\b(?:sin (?:dano|afectacion|artropatia) articular|sin artropatia|articulaciones? (?:sin dano|indemnes)|score articular normal)\b/, value: 'no'},
    {id: 'joint_health.4', ignoreNegation: true, description: 'Artrosis o dato articular inespecífico: confirmar si es artropatía hemofílica', re: /\b(?:artrosis|osteoartritis|artropatia degenerativa|gonartrosis|coxartrosis|hjhs|artralgias?|movilidad (?:reducida|limitada))\b/, reviewOnly: true}],
  bleed_severity: [
    {id: 'bleed_severity.1', description: 'Hemorragia con ingreso hospitalario', re: /\b(?:requiere|requirio|precisa|preciso|ha requerido|motivo de) ingreso(?: hospitalario)?|\bingres(?:o|ado|ada)(?: hospitalario)? por (?:hemorragia|sangrado|hemartrosis|hematoma)|\bhospitalizad[oa] por (?:hemorragia|sangrado|hemartrosis)/, value: 'hospital'},
    {id: 'bleed_severity.2', description: 'Hemorragia con manejo ambulatorio/domiciliario', re: /\b(?:hemorragia|sangrado|hemartrosis)[^.;]{0,80}\b(?:manejo|tratamiento)\s+(?:ambulatorio|en (?:el )?domicilio|domiciliario)|\b(?:manejo|tratamiento)\s+(?:ambulatorio|en (?:el )?domicilio|domiciliario)[^.;]{0,80}\b(?:hemorragia|sangrado|hemartrosis)/, value: 'outpatient'},
    {id: 'bleed_severity.3', ignoreNegation: true, description: 'Sin hemorragias', re: /\bsin (?:hemorragias|sangrados|hemartrosis|episodios hemorragicos)\b/, value: 'none'}],
  hemophilia_severity: [
    {id: 'hemophilia_severity.1', ignoreNegation: true, description: 'Gravedad expresa de la hemofilia', re: /\bhemofilia\s*(?:tipo\s*)?[ab]?\s*(leve|moderada|grave|severa)\b/, value: (m: RegExpMatchArray) => ok(m[1] === 'leve' ? 'mild' : m[1] === 'moderada' ? 'moderate' : 'severe', `Hemofilia ${m[1]}`)},
    {id: 'hemophilia_severity.2', ignoreNegation: true, description: 'Actividad FVIII/FIX (cortes del modelo: <1 %, 1–5 %, >5 y <40 %)', re: /\b(?:fviii|fix|factor viii|factor ix)(?::c)?\s*(?:basal|residual)?[^.;\d<>]{0,25}(<|>|<=|>=)?\s*(\d+(?:[.,]\d+)?)\s*%/,
      value: (m: RegExpMatchArray) => { const n = toNumber(m[2]); if (n === null) return undefined; const op = m[1] || '';
        if (op === '>' || op === '>=') return rev(`Actividad ${op}${n} %: no permite clasificar la gravedad`);
        if (op === '<' && n <= 1) return ok('severe', `Actividad <${n} % (grave: <1 %)`);
        if (op === '<') return rev(`Actividad <${n} %: no permite clasificar con el corte de 1 %`);
        if (n >= 40) return rev(`Actividad ${n} %: fuera del rango de hemofilia del modelo (<40 %)`);
        return ok(n < 1 ? 'severe' : n <= 5 ? 'moderate' : 'mild', `Actividad ${n} % (grave <1 %; moderada 1–5 %; leve >5 y <40 %)`); }}],
  vw_severity: [
    {id: 'vw_severity.1', ignoreNegation: true, description: 'Tipo de enfermedad de von Willebrand', re: /\b(?:enfermedad de von willebrand|von willebrand|evw|vwd)\b[^.;]{0,30}?\b(?:tipo\s*)?([123])\s*[abmn]?\b/, value: (m: RegExpMatchArray) => ok(`type${m[1]}`, `EVW tipo ${m[1]}`)}],
  bleeds: [
    {id: 'bleeds.1', ignoreNegation: true, ignoreTemporal: true, description: 'Recuento de hemorragias espontáneas al año (corte del modelo: >2 que requirieron tratamiento)', re: new RegExp('\\b' + NUM + '\\s+(?:hemartrosis|hemorragias|sangrados|episodios hemorragicos)\\s+espontane[oa]s?[^.;]{0,50}?(?:ultimo ano|ultimos (?:12|doce) meses|al ano|anuales|anual|este ano)'),
      value: fn((m, doc, o, s) => { const n = toNumber(m[1]); if (n === null) return undefined; const treated = /\b(?:trat\w+|requirieron|requirio|precis\w+|infusion\w*|factor)\b/.test(s);
        if (n <= 2) return ok('no', `${n} hemorragia(s) espontánea(s)/año (el modelo exige >2)`);
        return treated ? ok('yes', `${n} hemorragias espontáneas/año con tratamiento (corte del modelo: >2)`) : rev(`${n} hemorragias espontáneas/año: el modelo exige que requirieran tratamiento`, 'yes'); })},
    {id: 'bleeds.2', ignoreNegation: true, ignoreTemporal: true, description: 'Sin hemorragias en el último año', re: /\bsin (?:hemorragias|sangrados|hemartrosis|episodios hemorragicos)[^.;]{0,40}(?:ultimo ano|ultimos (?:12|doce) meses|este ano)\b/, value: 'no'},
    {id: 'bleeds.3', ignoreNegation: true, ignoreTemporal: true, description: 'Hemorragias o ABR sin precisar que sean espontáneas/con tratamiento [PENDIENTE]', re: new RegExp('\\b(?:abr\\b|tasa anualizada de sangrado|' + NUM + '\\s+(?:hemartrosis|hemorragias|sangrados)(?!\\s+espontane))'), exclude: /\bsin\b[^.;]{0,15}hemorragias|espontane/, reviewOnly: true}],
  comorbidities: [
    {id: 'comorbidities.1', description: 'Comorbilidades relevantes declaradas', whenNegated: 'no', re: /\b(?:comorbilidades? (?:relevantes?|significativas?|importantes?|multiples)|pluripatolog\w+|multimorbilidad)\b/, value: 'yes'},
    {id: 'comorbidities.2', ignoreNegation: true, description: 'Enfermedad concreta: el modelo no define qué comorbilidades son relevantes [PENDIENTE]', re: /\b(?:vih|vhc|hepatitis c|cancer|neoplasia|ictus|diabetes|osteoporosis|insuficiencia renal|hipertension arterial|cardiopatia)\b/, reviewOnly: true},
    {id: 'comorbidities.3', ignoreNegation: true, description: 'Sin comorbilidades', re: /\b(?:sin comorbilidades|sin otras patologias|sin otros diagnosticos)\b/, value: 'no'}],
  degenerative_joint: [
    {id: 'degenerative_joint.1', description: 'Patología articular degenerativa', whenNegated: 'no', re: /\b(?:artrosis|osteoartritis|artropatia degenerativa|patologia articular degenerativa|gonartrosis|coxartrosis)\b/, value: 'yes'}],
  psychological: [
    {id: 'psychological.1', description: 'Problemas psicológicos / de salud mental (término general)', whenNegated: 'no', re: /\b(?:problemas? (?:psicologicos?|de salud mental|psiquiatricos?)|trastorno (?:psicologico|psiquiatrico)|salud mental alterada)\b/, value: 'yes'},
    {id: 'psychological.2', description: 'Ansiedad o depresión', whenNegated: 'review', whenHistorical: 'review', re: /\b(?:ansiedad|depresion|sindrome depresivo|cuadro ansioso|cuadro depresivo|trastorno ansioso|trastorno depresivo)\b/, value: 'yes'}],
  route: [
    {id: 'route.1', ignoreNegation: true, description: 'Vía subcutánea e intravenosa', re: /\bsubcutane\w*[^.;]{0,60}\bintravenos\w*|\bintravenos\w*[^.;]{0,60}\bsubcutane\w*|\bsc\b[^.;]{0,30}\biv\b|\biv\b[^.;]{0,30}\bsc\b/, value: 'both'},
    {id: 'route.2', ignoreNegation: true, description: 'Vía intravenosa', re: /\b(?:via )?(?:intravenos[oa]|endovenos[oa])\b|\bvia iv\b|\biv\b/, exclude: /subcutane|\bsc\b/, value: 'iv'},
    {id: 'route.3', ignoreNegation: true, description: 'Vía subcutánea/oral/intramuscular (otras)', re: /\b(?:via )?(?:subcutane[oa]|oral|intramuscular)\b|\bvia sc\b|\bsc\b/, exclude: /intravenos|endovenos|\biv\b/, value: 'other'}],
  regimen_changes: [
    {id: 'regimen_changes.1', ignoreNegation: true, ignoreTemporal: true, description: 'Cambio de dosis o pauta desde la última dispensación', re: /\b(?:ajuste|cambio|modificacion|aumento|reduccion|incremento)\s+(?:de |en )?(?:la )?(?:dosis|pauta|regimen|frecuencia)\b|\bse (?:ha )?(?:aumentado|reducido|modificado|cambiado|ajustado) (?:la )?(?:dosis|pauta)/,
      exclude: /\bsin (?:cambios|modificaciones)\b/, value: fn((m, doc, o, s) => DONE_REF.test(s) ? ok('dose', 'Cambio de dosis/pauta desde la última dispensación') : rev('Cambio de dosis/pauta sin referencia a la última dispensación: confirmar', 'dose'))},
    {id: 'regimen_changes.2', ignoreNegation: true, ignoreTemporal: true, description: 'Dosis adicionales o modificación puntual', re: /\b(?:dosis adicional(?:es)?|dosis extra|modificacion puntual)\b/, value: fn((m, doc, o, s) => DONE_REF.test(s) ? ok('extra', 'Dosis adicionales desde la última dispensación') : rev('Dosis adicionales sin referencia a la última dispensación: confirmar', 'extra'))},
    {id: 'regimen_changes.3', ignoreNegation: true, ignoreTemporal: true, description: 'Sin cambios', re: /\bsin (?:cambios|modificaciones) (?:en |de |del )?(?:la |el )?(?:dosis|pauta|tratamiento|regimen)\b/, value: fn((m, doc, o, s) => DONE_REF.test(s) ? ok('none', 'Sin cambios desde la última dispensación') : rev('Sin cambios: no se indica desde cuándo (el modelo evalúa desde la última dispensación)', 'none'))}],
  home_delivery: [
    {id: 'home_delivery.1', description: 'Dispensación/entrega domiciliaria', whenNegated: 'no', re: /\b(?:(?:dispensacion|entrega|envio) (?:de la medicacion )?(?:domiciliari[ao]|a domicilio|en (?:su )?domicilio)|medicacion (?:enviada )?a domicilio|recibe la medicacion en (?:su )?domicilio|dispensacion en oficina de farmacia)\b/, value: 'yes'},
    {id: 'home_delivery.2', ignoreNegation: true, description: 'Dispensación presencial en el hospital', re: /\b(?:dispensacion (?:hospitalaria )?presencial|recoge (?:la |su )?(?:medicacion|tratamiento) en (?:el )?(?:servicio de farmacia|hospital)|retira (?:la |su )?(?:medicacion|tratamiento) en (?:el )?(?:servicio de farmacia|hospital))\b/, value: 'no'}],
  prophylaxis: [
    {id: 'prophylaxis.1', description: 'Régimen profiláctico (si hay negación cercana → revisión: el alcance de una negación en una enumeración puede abarcar la profilaxis)', whenNegated: 'review', exclude: /\b(?:sin|no (?:recibe|toma|realiza|esta en|sigue|lleva)|nunca ha (?:recibido|tomado))\s+(?:ningun )?(?:tratamiento |regimen )?(?:profilaxis|profilactic[oa])\b/, whenSuspended: 'review', whenPlanned: 'review', whenHistorical: 'review', re: /\b(?:tratamiento )?profilactic[oa]\b|\bprofilaxis(?: primaria| secundaria| terciaria)?\b/, value: 'yes'},
    {id: 'prophylaxis.3', ignoreNegation: true, description: 'Sin profilaxis (declarado de forma directa)', re: /\b(?:sin|no (?:recibe|toma|realiza|esta en|sigue|lleva)|nunca ha (?:recibido|tomado))\s+(?:ningun )?(?:tratamiento |regimen )?(?:profilaxis|profilactic[oa])\b/, value: 'no'},
    {id: 'prophylaxis.2', ignoreNegation: true, description: 'Tratamiento solo a demanda', re: /\b(?:solo|unicamente|exclusivamente) a demanda\b|\btratamiento a demanda\b|\bregimen a demanda\b|\b(?:factor|fviii|fix|concentrado)[^.;]{0,30} a demanda\b/, exclude: /profilaxis|profilactic/, value: 'no'}],
  nonadherence: [
    {id: 'nonadherence.1', description: 'Falta de adherencia', whenNegated: 'no', whenSuspected: 'yes', re: /\b(?:sospecha de (?:falta de )?(?:mala )?adherencia|falta de adherencia|(?:mala|baja|escasa|irregular|deficiente|suboptima|pobre) adherencia|adherencia (?:suboptima|insuficiente|baja|mala|deficiente|irregular)|no adherente|incumplimiento(?: terapeutico)?|(?:administraciones|dosis) omitidas?|omite (?:dosis|administraciones)|olvida (?:dosis|administraciones|infusiones)|abandono (?:del )?tratamiento)\b/, value: 'yes'},
    {id: 'nonadherence.2', description: 'Buena adherencia', whenNegated: 'review', re: /\b(?:(?:buena|correcta|adecuada|optima|excelente) adherencia|adherencia (?:buena|correcta|adecuada|optima|excelente|total)|adherente|cumplimiento (?:correcto|adecuado|optimo))\b/, exclude: /\bno adherente\b/, value: 'no'},
    {id: 'nonadherence.3', ignoreNegation: true, description: 'Adherencia cuantificada: el modelo no fija corte [PENDIENTE]', re: /\b(?:adherencia|pdc|mpr|persistencia)\b[^.;]{0,25}\d+(?:[.,]\d+)?\s*%/, exclude: /\b(?:buena|mala|baja|suboptima|optima|correcta|adecuada|deficiente) adherencia|adherencia (?:buena|mala|baja|suboptima|optima|correcta|adecuada|deficiente)/, reviewOnly: true}],
  socioeconomic: [
    {id: 'socioeconomic.1', description: 'Entorno/situación socioeconómica desfavorable, aislamiento, dependencia', whenNegated: 'no', re: /\b(?:sin apoyo (?:familiar|social|sociofamiliar)|sin red de apoyo|aislamiento social|situacion (?:economica|socioeconomica) (?:desfavorable|precaria)|vulnerabilidad social|riesgo social|dependencia (?:funcional )?(?:severa|total)|precariedad economica|trabajador(?:a)? social|servicios sociales)\b/, value: 'yes'},
    {id: 'socioeconomic.2', ignoreNegation: true, description: 'Vive solo / cuidador: no permite concluir [PENDIENTE]', re: /\b(?:vive solo|vive sola|viudo|viuda)\b/, reviewOnly: true},
    {id: 'socioeconomic.3', ignoreNegation: true, description: 'Buen apoyo / situación estable', re: /\b(?:buen apoyo (?:familiar|social|sociofamiliar)|apoyo (?:familiar|social) adecuado|situacion (?:economica|socioeconomica) (?:estable|adecuada|normal))\b/, value: 'no'}],
  lifestyle_intense: [
    {id: 'lifestyle_intense.1', description: 'Actividad física intensa / deporte de contacto', whenNegated: 'no', re: /\b(?:actividad fisica intensa|ejercicio intenso|deporte (?:intenso|de contacto|de alto impacto)|practica (?:futbol|baloncesto|rugby|boxeo|artes marciales))\b/, value: 'yes'},
    {id: 'lifestyle_intense.2', ignoreNegation: true, description: 'Sedentario / sin deporte', re: /\b(?:sedentari[oa]|sin actividad fisica|no practica (?:ningun )?(?:deporte|ejercicio))\b/, value: 'no'}],
  lifestyle_cv: [
    {id: 'lifestyle_cv.1', description: 'Factores de riesgo cardiovascular (término general)', whenNegated: 'no', re: /\b(?:factores? de riesgo cardiovascular|riesgo cardiovascular (?:alto|elevado))\b/, value: 'yes'},
    {id: 'lifestyle_cv.2', description: 'HTA, dislipemia, tabaquismo activo o diabetes', whenNegated: 'review', whenHistorical: 'review', re: /\b(?:hipertension arterial|hta|dislipemia|hipercolesterolemia|tabaquismo activo|fumador(?:a)?|fuma|diabetes(?: mellitus)?|dm2)\b/, exclude: /\b(?:ex ?-?fumador(?:a)?|dejo de fumar|dejo el tabaco)\b/, value: 'yes'},
    {id: 'lifestyle_cv.3', ignoreNegation: true, description: 'Exfumador: no es tabaquismo activo', re: /\b(?:ex ?-?fumador(?:a)?|dejo de fumar|dejo el tabaco)\b/, reviewOnly: true}],
  access: [
    {id: 'access.1', description: 'Dificultades de acceso hospitalario', whenNegated: 'no', re: /\b(?:dificultad(?:es)? (?:para |de )?(?:acudir|desplazarse|desplazamiento|acceso|acceder|transporte)|problemas? de (?:transporte|acceso|movilidad)|barreras? de acceso|sin transporte|dependiente para (?:acudir|desplazarse))\b/, value: 'yes'},
    {id: 'access.2', ignoreNegation: true, description: 'Distancia/ruralidad: el modelo no fija corte [PENDIENTE]', re: /\b(?:vive a \d+\s*km|\d+\s*km del hospital|zona rural|aislamiento geografico|lejos del hospital)\b/, exclude: /\b(?:dificultad(?:es)? (?:para |de )?(?:acudir|desplazarse|acceso)|problemas? de (?:transporte|acceso))\b/, reviewOnly: true}],
  knowledge: [
    {id: 'knowledge.1', description: 'Conocimiento limitado de la enfermedad', whenNegated: 'no', re: /\b(?:conocimientos? (?:limitados?|insuficientes?|escasos?|deficientes?)|desconoce (?:el |su )?(?:manejo|enfermedad|tratamiento)|escaso conocimiento|poco conocimiento)\b/, value: 'yes'},
    {id: 'knowledge.2', ignoreNegation: true, description: 'Buen conocimiento de la enfermedad', re: /\b(?:(?:buen|adecuado|amplio) conocimiento (?:de|sobre) (?:su )?(?:enfermedad|tratamiento|hemofilia|manejo)|conoce (?:bien )?(?:su )?(?:enfermedad|patologia) y (?:su )?tratamiento|manejo adecuado de (?:su )?enfermedad)\b/, value: 'no'}],
  transition: [
    {id: 'transition.1', description: 'Transición pediátrico-adulto', whenNegated: 'no', re: /\b(?:transicion\s+(?:pediatric\w*\s*(?:[-/]|a|al)?\s*)?(?:al?\s+)?(?:ambito\s+)?adult\w*|(?:proceso|programa) de transicion|(?:paciente )?en transicion)\b/, value: 'yes'},
    {id: 'transition.2', ignoreNegation: true, description: 'Procedente de pediatría: confirmar si sigue en transición', re: /\b(?:transferid[oa] (?:desde|de) pediatria|procedente de pediatria|derivad[oa] desde pediatria)\b/, exclude: /transicion/, reviewOnly: true}],
  quality_life: [
    {id: 'quality_life.1', description: 'Baja calidad de vida declarada', whenNegated: 'no', re: /\b(?:(?:baja|mala|peor) calidad de vida|deterioro de la calidad de vida|calidad de vida (?:baja|mala|deteriorada|disminuida|reducida))\b/, value: 'yes'},
    {id: 'quality_life.2', ignoreNegation: true, description: 'Puntuación de cuestionario: el corte de «baja» no está en el modelo [PENDIENTE]', re: /\b(?:sf-?36|eq-?5d|haemo-?qol-?a?|haem-a-qol)\b[^.;]{0,30}\d/, reviewOnly: true},
    {id: 'quality_life.3', description: 'Buena calidad de vida', whenNegated: 'review', re: /\b(?:(?:buena|optima|adecuada) calidad de vida|calidad de vida (?:buena|optima|adecuada|aceptable))\b/, value: 'no'}],
  advanced_therapy: [
    {id: 'advanced_therapy.1', whenNegated: 'review', whenPlanned: 'review', description: 'Terapia génica/avanzada (activa la regla obligatoria: solo si consta que se ha recibido)', re: ADV,
      exclude: /\b(?:no (?:ha )?(?:recibido|sido tratad[oa] con|realizado)|sin|nunca (?:ha )?recibido)\b[^.;]{0,15}(?:terapia|terapias|etranacogene|hemgenix|valoctocogene|roctavian|fidanacogene|beqvez)/,
      value: fn((m, doc, o, s) => /\b(?:candidat\w+|valoracion|se plantea|planteada|planteado|elegible|pendiente|lista de espera|derivad[oa] para|solicit\w+|informad[oa] sobre|posible|futura|considerar)\b/.test(s) ? rev('Terapia génica/avanzada planteada o en valoración: la regla obligatoria exige tratamiento recibido', 'yes')
        : /\b(?:recibi\w+|administrad[oa]|tratad[oa] con|infundid[oa]|infusion|realizad[oa]|tras (?:la )?terapia|postterapia|post-terapia|recibe)\b/.test(s) ? ok('yes', 'Terapia génica/avanzada recibida (regla obligatoria del modelo: Prioridad 1)')
        : rev('Terapia génica/avanzada mencionada sin indicar que se haya recibido: confirmar', 'yes'))},
    {id: 'advanced_therapy.2', ignoreNegation: true, description: 'Sin terapia génica/avanzada', re: /\b(?:no (?:ha )?(?:recibido|sido tratad[oa] con|realizado)|sin|nunca (?:ha )?recibido)\s+(?:ninguna\s+)?(?:terapia (?:genica|avanzada)|terapias avanzadas)\b/, value: 'no'}]
};

const IV: Record<string, [string, string, string]> = {
  pathology: ['clinical', '¿Qué patología tiene (hemofilia A, hemofilia B o enfermedad de von Willebrand)?', 'Determina qué variables puntúan (gravedad, inhibidores).'],
  age: ['other', 'Confirme la edad (el modelo es para adultos ≥18 años).', 'Tramos del modelo: 18–50 (1 punto) y >50 (2 puntos).'],
  obesity: ['clinical', '¿Tiene IMC ≥30 kg/m²?', 'Corte del modelo.'],
  inhibitors: ['clinical', '¿Tiene inhibidores frente a FVIII o FIX?', 'Puntúa 3 (solo hemofilia).'],
  pain: ['clinical', '¿Cómo es el dolor (sin dolor, leve/moderado, persistente por daño articular, agudo por hemartrosis/hematoma)?', 'Puntúa 0–3.'],
  joint_health: ['clinical', '¿Hay artropatía, contracturas, deformidades, discapacidad o prótesis relacionadas?', 'Puntúa 3.'],
  bleed_severity: ['clinical', '¿Las hemorragias requieren ingreso hospitalario o se manejan de forma ambulatoria/domiciliaria?', 'La puntuación original asigna 3 al manejo ambulatorio y 2 al ingreso (documentado en el modelo).'],
  hemophilia_severity: ['clinical', '¿Cuál es la actividad basal de FVIII/FIX (<1 %, 1–5 %, >5 y <40 %)?', 'Puntúa 0–3 (solo hemofilia).'],
  vw_severity: ['clinical', '¿Qué tipo de enfermedad de von Willebrand tiene (1, 2 o 3)?', 'Puntúa 0–3 (solo EVW).'],
  bleeds: ['clinical', '¿Ha tenido más de 2 hemorragias espontáneas al año que requirieron tratamiento?', 'Puntúa 4.'],
  comorbidities: ['clinical', '¿Tiene comorbilidades relevantes? (el modelo no define cuáles) [PENDIENTE]', 'Puntúa 1.'],
  degenerative_joint: ['clinical', '¿Tiene patología articular degenerativa?', 'Puntúa 2.'],
  psychological: ['clinical', '¿Tiene ansiedad, depresión u otros problemas de salud mental?', 'Puntúa 3.'],
  route: ['pharmacotherapy', '¿Cuál es la vía de administración actual (IV, SC + IV u otra)?', 'Puntúa 0–2.'],
  regimen_changes: ['pharmacotherapy', '¿Ha cambiado la dosis/pauta o ha usado dosis adicionales desde la última dispensación?', 'Puntúa 0–3.'],
  home_delivery: ['pharmacotherapy', '¿Recibe la medicación en domicilio u oficina de farmacia sin visita presencial?', 'Puntúa 1.'],
  prophylaxis: ['pharmacotherapy', '¿Está en régimen profiláctico?', 'Puntúa 3.'],
  nonadherence: ['adherence', 'Valore la adherencia/persistencia (dispensaciones, HCE) [PENDIENTE: instrumento no definido].', 'Puntúa 4.'],
  socioeconomic: ['socialSupport', '¿Hay entorno familiar o socioeconómico desfavorable, aislamiento, dependencia o falta de apoyo?', 'Puntúa 3.'],
  lifestyle_intense: ['socialSupport', '¿Practica actividad física intensa o deporte de contacto?', 'Puntúa 1.'],
  lifestyle_cv: ['clinical', '¿Tiene uno o más factores de riesgo cardiovascular?', 'Puntúa 2.'],
  access: ['socialSupport', '¿Tiene dificultades de acceso hospitalario (viajes, dependencia, recursos)?', 'Puntúa 2.'],
  knowledge: ['healthLiteracy', '¿Tiene conocimiento limitado de su enfermedad?', 'Puntúa 3.'],
  transition: ['socialSupport', '¿Está en transición pediátrico-adulto?', 'Puntúa 4.'],
  quality_life: ['clinical', '¿Tiene baja calidad de vida según un cuestionario validado? (variable adicional, opcional)', 'Puntúa 1; no formó parte del pretest de los cortes.'],
  advanced_therapy: ['pharmacotherapy', '¿Ha recibido terapia génica o terapia avanzada?', 'Regla obligatoria del modelo: Prioridad 1.']
};
const LABEL: Record<string, string> = {pathology: 'Patología', comorbidities: 'Comorbilidades relevantes', degenerative_joint: 'Patología articular degenerativa', lifestyle_intense: 'Actividad física intensa', lifestyle_cv: 'Factores de riesgo cardiovascular', advanced_therapy: 'Terapia génica/avanzada'};
const EXTRACTOR_IDS = ['pathology', 'age', 'obesity', 'inhibitors', 'pain', 'joint_health', 'bleed_severity', 'hemophilia_severity', 'vw_severity', 'bleeds', 'comorbidities', 'degenerative_joint', 'psychological', 'route', 'regimen_changes', 'home_delivery', 'prophylaxis', 'nonadherence', 'socioeconomic', 'lifestyle_intense', 'lifestyle_cv', 'access', 'knowledge', 'transition', 'quality_life', 'advanced_therapy'];
const DERIVABLE = new Set(['route']);
const labelOf = (id: string) => LABEL[id] ?? MODEL.find((v) => v.id === id)?.name ?? id;
const dimOf = (id: string) => MODEL.find((v) => v.id === id)?.dimension ?? (id.startsWith('comorbidities') || id === 'degenerative_joint' ? 'clinical' : id.startsWith('lifestyle') ? 'social' : id === 'advanced_therapy' ? 'pharmacotherapeutic' : 'clinical');
const KIND: Record<string, string> = {pathology: 'choice', age: 'choice', pain: 'choice', bleed_severity: 'choice', hemophilia_severity: 'choice', vw_severity: 'choice', route: 'choice', regimen_changes: 'choice'};

export const variables = EXTRACTOR_IDS.map((id) => ({
  id, label: labelOf(id), dimension: dimOf(id), kind: KIND[id] ?? 'yesno',
  resolution: DERIVABLE.has(id) ? 'derivable' : 'extractable',
  interview: {category: IV[id][0], question: IV[id][1], why: IV[id][2]},
  windowMonths: id === 'bleeds' ? 12 : undefined, rules: RULES[id] || []
}));

/** Vía de administración inferida de fármacos nombrados (sin vía expresa en el texto): propuesta ámbar. */
function routeProposals(doc: any, api: any, opts: any) {
  if (ROUTE_EXPLICIT.test(doc.t)) return [];
  const seen = (re: RegExp) => { for (const m of doc.t.matchAll(new RegExp(re.source, 'g'))) { const c = coreContextOf(doc, m.index, m.index + m[0].length, {referenceDate: opts.referenceDate}); if (c.family || c.negated || c.uncertain || c.noInfo || c.resolved || c.planned || c.suspended) continue; return m; } return null; };
  const iv = seen(IV_AGENT), sc = seen(SC_AGENT); if (!iv && !sc) return [];
  const first = (iv ?? sc) as RegExpMatchArray, ev = evidenceOf(doc, first.index as number, (first.index as number) + first[0].length, null);
  const value = iv && sc ? 'both' : iv ? 'iv' : 'other';
  return [api.derived('route', {rule: 'route.farmaco', value, review: true, evidence: ev, reason: `Vía inferida del fármaco (${iv && sc ? 'factor IV + agente subcutáneo' : iv ? 'factor de coagulación IV' : 'agente subcutáneo'}) [PENDIENTE: revisión por farmacéutico de hospital]; confirmar la vía real.`})];
}

export const adapter = {
  id: 'cmo-coagulopatias', name: 'CMO Coagulopatías Congénitas', version: ADAPTER_VERSION,
  vocabulary: ['hemofilia', 'inhibidores', 'hemartrosis', 'profilaxis', 'artropatia', 'adherencia', 'subcutanea', 'intravenosa', 'dispensacion', 'domicilio', 'obesidad', 'ansiedad', 'depresion', 'hemorragias', 'espontaneas', 'transicion', 'comorbilidades', 'willebrand', 'emicizumab'],
  variables,
  derive({doc, opts}: any, api: any) { return routeProposals(doc, api, opts); },
  fromMeds() { return []; },
  uncertainty: null as any
};

/** Valores del extractor → respuestas del modelo (multi: lista de opciones confirmadas «Sí»). Lo no informado queda sin responder. */
export function toAnswers(values: Record<string, any>): {answers: Answers; pathology?: Pathology} {
  const a: Answers = {}; const direct = MODEL.filter((v) => !v.multi).map((v) => v.id).concat('advanced_therapy');
  for (const id of direct) if (values[id] !== undefined && values[id] !== null) a[id] = values[id];
  const multi = (id: string, map: Record<string, string>) => { const known = Object.keys(map).filter((k) => values[k] !== undefined && values[k] !== null); if (!known.length) return; a[id] = known.filter((k) => values[k] === 'yes').map((k) => map[k]); };
  multi('comorbidities_joint', {comorbidities: 'comorbidities', degenerative_joint: 'degenerative_joint'});
  multi('lifestyle', {lifestyle_intense: 'intense', lifestyle_cv: 'cv_risk'});
  return {answers: a, pathology: values.pathology ?? undefined};
}

/** Incertidumbre con el motor original. engine = {determineFinalPriority}. Dominio finito tomado del modelo. */
export function withCase(engine: {determineFinalPriority: (a: Answers, p?: Pathology) => {score: number; final: number}}) {
  const domain: Record<string, string[]> = {pathology: ['ha', 'hb', 'vw'], advanced_therapy: ['yes', 'no']};
  for (const v of MODEL) { if (v.multi) continue; domain[v.id] = v.options.map((o) => o.value); }
  domain.comorbidities = ['yes', 'no']; domain.degenerative_joint = ['yes', 'no']; domain.lifestyle_intense = ['yes', 'no']; domain.lifestyle_cv = ['yes', 'no'];
  delete domain.quality_life; // variable adicional opcional: no forma parte de los cortes
  return {...adapter, uncertainty: {domain, levelOrder: ['P3', 'P2', 'P1'],
    evaluate: (values: Record<string, any>) => { const {answers, pathology} = toAnswers(values); const r = engine.determineFinalPriority(answers, pathology); return {score: r.score, level: `P${r.final}`}; }}};
}
export {applicableVariables};

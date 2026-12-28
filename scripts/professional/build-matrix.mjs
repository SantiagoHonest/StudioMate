// Builds the professional capability matrix (JSON + Markdown) and the use-case coverage from
// capabilities.mjs, scenarios.mjs and sources.mjs.
//   node scripts/professional/build-matrix.mjs          writes the files
//   node scripts/professional/build-matrix.mjs --check  fails if they are out of date
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAPABILITIES, CATEGORIES } from './capabilities.mjs';
import { SCENARIOS } from './scenarios.mjs';
import { RESEARCH_DATE, SOURCES } from './sources.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'docs', 'professional');

export const LEGEND = {
  status: {
    'verified-live': 'Verificada en Live real',
    implemented: 'Implementada; script real probado contra Live falso',
    'simulator-only': 'Implementada; probada solo en el simulador',
    partial: 'Parcial',
    'not-implemented': 'No implementada',
    excluded: 'Excluida por decisión de seguridad',
  },
  class: {
    A: 'Implementada y verificada',
    B: 'Accesible mediante interfaces disponibles',
    C: 'Requiere desarrollo complementario',
    D: 'Requiere determinados productos o ediciones',
    E: 'Sin solución fiable identificada',
  },
  editions: {
    'lite+': 'Todas las ediciones de Live 12 (incluida Lite)',
    'standard+': 'Standard y Suite',
    suite: 'Solo Suite',
    live13: 'Live 13 (anunciado, beta)',
  },
  access: { read: 'Lectura', write: 'Escritura', 'read-write': 'Lectura y escritura' },
  reversibility: {
    'n/a': 'No aplica (no cambia Live)',
    'undo-live': 'Deshacer de Live (⌘Z humano)',
    compensable: 'StudioMate puede restaurar el estado guardado',
    none: 'No reversible',
  },
  priority: {
    P0: 'Mejora inmediata',
    P1: 'Fundamental',
    P2: 'Profesional',
    P3: 'Experimental o condicionada',
  },
  confidence: { high: 'Alta', medium: 'Media', low: 'Baja' },
  evidenceKind: {
    experimental: 'Verificación experimental',
    official: 'Documentación oficial',
    unofficial: 'Referencia no oficial',
    hypothesis: 'Hipótesis',
  },
};

const IMPLEMENTED = ['verified-live', 'implemented', 'simulator-only'];

function defaultEvidence(status) {
  return [...IMPLEMENTED, 'partial'].includes(status) ? 'experimental' : 'official';
}

function defaultConfidence(status, evidenceKind) {
  if (status === 'verified-live') return 'high';
  if (evidenceKind === 'official' || evidenceKind === 'experimental') return 'medium';
  return 'low';
}

/** Expands the short source entries into the full, explicit records of the JSON. */
export function expandCapability(entry) {
  const access = entry.rw ?? 'write';
  const evidenceKind = entry.ev ?? defaultEvidence(entry.status);
  return {
    id: entry.id,
    category: entry.category,
    name: entry.name,
    description: entry.desc,
    useCase: entry.use,
    status: entry.status,
    class: entry.class,
    method: entry.how,
    alternatives: entry.alt ?? [],
    editions: entry.ed ?? 'lite+',
    access,
    reversibility: entry.rev ?? (access === 'read' ? 'n/a' : 'undo-live'),
    risk: entry.risk ?? 'low',
    limitations: entry.lim ?? null,
    complexity: entry.cx ?? 'M',
    dependencies: entry.dep ?? [],
    needsAudio: entry.audio ?? false,
    needsRealTest: entry.status !== 'verified-live',
    priority: entry.pri ?? 'P2',
    confidence: entry.conf ?? defaultConfidence(entry.status, evidenceKind),
    evidenceKind,
    sources: entry.src ?? [],
    studiomateOperations: entry.ops ?? [],
  };
}

function scenarioCoverage(scenario, byId) {
  const steps = scenario.steps.map(([action, capability]) => {
    const found = byId.get(capability);
    return { action, capability, status: found.status, class: found.class };
  });
  const verified = steps.filter((step) => step.status === 'verified-live').length;
  const implemented = steps.filter((step) => IMPLEMENTED.includes(step.status)).length;
  const percent = (count) => Math.round((count / steps.length) * 100);
  return {
    ...scenario,
    steps,
    coverage: {
      steps: steps.length,
      verifiedLive: verified,
      implemented,
      verifiedLivePercent: percent(verified),
      implementedPercent: percent(implemented),
      blocking: steps
        .filter((step) => !IMPLEMENTED.includes(step.status))
        .map((step) => step.capability),
    },
  };
}

function countBy(items, key) {
  const counts = {};
  for (const item of items) counts[item[key]] = (counts[item[key]] ?? 0) + 1;
  return counts;
}

/** Throws on any broken reference, so the generated files never cite missing data. */
function validate(capabilities) {
  const ids = new Set();
  const categories = new Set(CATEGORIES.map((category) => category.id));
  for (const capability of capabilities) {
    if (ids.has(capability.id)) throw new Error(`Duplicate capability ${capability.id}`);
    ids.add(capability.id);
    if (!categories.has(capability.category))
      throw new Error(`Unknown category in ${capability.id}`);
    if (!LEGEND.status[capability.status]) throw new Error(`Unknown status in ${capability.id}`);
    if (!LEGEND.class[capability.class]) throw new Error(`Unknown class in ${capability.id}`);
    if (!LEGEND.editions[capability.editions])
      throw new Error(`Unknown editions in ${capability.id}`);
    if (!capability.description || !capability.useCase)
      throw new Error(`Missing text in ${capability.id}`);
    if (!capability.sources.length) throw new Error(`No sources in ${capability.id}`);
    for (const source of capability.sources) {
      if (!SOURCES[source]) throw new Error(`Unknown source ${source} in ${capability.id}`);
    }
    if ((capability.class === 'A') !== (capability.status === 'verified-live')) {
      throw new Error(`Class A must match verified-live in ${capability.id}`);
    }
  }
  for (const scenario of SCENARIOS) {
    for (const [, capability] of scenario.steps) {
      if (!ids.has(capability)) throw new Error(`Scenario ${scenario.id} cites ${capability}`);
    }
  }
}

export function buildMatrix() {
  const capabilities = CAPABILITIES.map(expandCapability);
  validate(capabilities);
  const byId = new Map(capabilities.map((capability) => [capability.id, capability]));
  return {
    schemaVersion: 1,
    researchDate: RESEARCH_DATE,
    generatedBy: 'scripts/professional/build-matrix.mjs',
    legend: LEGEND,
    sources: SOURCES,
    categories: CATEGORIES,
    summary: {
      capabilities: capabilities.length,
      byClass: countBy(capabilities, 'class'),
      byStatus: countBy(capabilities, 'status'),
    },
    capabilities,
    scenarios: SCENARIOS.map((scenario) => scenarioCoverage(scenario, byId)),
  };
}

// --- Markdown ---

const sourceLink = (key) => {
  const source = SOURCES[key];
  return source.url ? `[${source.title}](${source.url})` : source.title;
};
const list = (items) => (items.length ? items.join('; ') : '—');
const cell = (text) => String(text).replaceAll('|', '\\|');

function matrixMarkdown(matrix) {
  const { legend } = matrix;
  const lines = [
    '# Matriz profesional de capacidades',
    '',
    `Fecha de investigación: ${matrix.researchDate}. Archivo generado por`,
    '`scripts/professional/build-matrix.mjs` a partir de `scripts/professional/*.mjs`: no se edita a',
    'mano. La misma información, completa y estructurada, está en',
    '[capability-matrix.json](capability-matrix.json).',
    '',
    '## Leyenda',
    '',
    '| Clase | Significado |',
    '| --- | --- |',
    ...Object.entries(legend.class).map(([key, text]) => `| ${key} | ${text} |`),
    '',
    '| Estado | Significado |',
    '| --- | --- |',
    ...Object.entries(legend.status).map(([key, text]) => `| \`${key}\` | ${text} |`),
    '',
    'Evidencia: experimental (medido en este proyecto), oficial (Ableton, Cycling ’74, Apple,',
    'Steinberg), no oficial (terceros) o hipótesis (pendiente de prueba). Las funciones del LOM están',
    'documentadas para Max for Live; usarlas desde un Remote Script Python exige probarlas en Live.',
    '',
    '## Resumen',
    '',
    `${matrix.summary.capabilities} capacidades.`,
    '',
    '| Clase | Capacidades |',
    '| --- | --- |',
    ...Object.keys(legend.class).map((key) => `| ${key} | ${matrix.summary.byClass[key] ?? 0} |`),
    '',
    '| Estado | Capacidades |',
    '| --- | --- |',
    ...Object.keys(legend.status).map(
      (key) => `| \`${key}\` | ${matrix.summary.byStatus[key] ?? 0} |`,
    ),
    '',
  ];
  for (const category of matrix.categories) {
    const items = matrix.capabilities.filter((capability) => capability.category === category.id);
    lines.push(`## ${category.title}`, '');
    lines.push('| Capacidad | Estado | Clase | Ediciones | Acceso | Prioridad | Confianza |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- |');
    for (const item of items) {
      lines.push(
        `| ${cell(item.name)} | \`${item.status}\` | ${item.class} | ${item.editions} | ${legend.access[item.access]} | ${item.priority} | ${legend.confidence[item.confidence]} |`,
      );
    }
    lines.push('');
    for (const item of items) {
      lines.push(`### ${item.name} (\`${item.id}\`)`, '');
      lines.push(`${item.description} Caso profesional: ${item.useCase}`, '');
      lines.push(`- Método principal: ${item.method}`);
      lines.push(`- Alternativas: ${list(item.alternatives)}`);
      lines.push(
        `- Reversibilidad: ${legend.reversibility[item.reversibility]}. Riesgo: ${item.risk}. Complejidad: ${item.complexity}.`,
      );
      lines.push(`- Dependencias: ${list(item.dependencies)}`);
      if (item.limitations) lines.push(`- Limitaciones: ${item.limitations}`);
      lines.push(
        `- Prueba en Live real: ${item.needsRealTest ? 'necesaria' : 'hecha'}${item.needsAudio ? '; requiere audio' : ''}`,
      );
      lines.push(
        `- Evidencia (${legend.evidenceKind[item.evidenceKind]}): ${item.sources.map(sourceLink).join('; ')}`,
      );
      if (item.studiomateOperations.length) {
        lines.push(
          `- Operaciones: ${item.studiomateOperations.map((name) => `\`${name}\``).join(', ')}`,
        );
      }
      lines.push('');
    }
  }
  lines.push('## Fuentes', '');
  for (const key of Object.keys(matrix.sources)) lines.push(`- \`${key}\`: ${sourceLink(key)}`);
  lines.push('');
  return lines.join('\n');
}

function useCasesMarkdown(matrix) {
  const lines = [
    '# Casos profesionales de aceptación',
    '',
    `Fecha: ${matrix.researchDate}. Generado por \`scripts/professional/build-matrix.mjs\`.`,
    '',
    'Cada escenario se divide en pasos verificables; cada paso necesita una capacidad de la',
    '[matriz](CAPABILITY_MATRIX.md). La cobertura no se estima: es el número de pasos cuya capacidad',
    'está verificada en Live real (**Live**) o al menos implementada (**Impl.**, incluye simulador y',
    'Live falso), dividido entre los pasos del escenario. Los pasos parciales cuentan como no',
    'cubiertos. «Bloqueantes» son las capacidades no implementadas, parciales o excluidas.',
    '',
    '## Resumen',
    '',
    '| Id | Escenario | Pasos | Live | Impl. | Bloqueantes |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  for (const scenario of matrix.scenarios) {
    const { coverage } = scenario;
    lines.push(
      `| ${scenario.id} | ${cell(scenario.title)} | ${coverage.steps} | ${coverage.verifiedLivePercent} % | ${coverage.implementedPercent} % | ${coverage.blocking.length ? coverage.blocking.map((id) => `\`${id}\``).join(', ') : '—'} |`,
    );
  }
  lines.push('');
  for (const scenario of matrix.scenarios) {
    lines.push(`## ${scenario.id}. ${scenario.title}`, '', scenario.goal, '');
    lines.push(`Criterios de éxito: ${scenario.success.join('; ')}.`, '');
    lines.push('| Paso | Capacidad | Estado | Clase |', '| --- | --- | --- | --- |');
    for (const step of scenario.steps) {
      lines.push(
        `| ${cell(step.action)} | \`${step.capability}\` | \`${step.status}\` | ${step.class} |`,
      );
    }
    const { coverage } = scenario;
    lines.push(
      '',
      `Cobertura: ${coverage.verifiedLive}/${coverage.steps} pasos en Live real, ${coverage.implemented}/${coverage.steps} implementados.`,
      '',
    );
  }
  return lines.join('\n');
}

// --- Files ---

function outputs() {
  const matrix = buildMatrix();
  return {
    matrix,
    files: {
      'capability-matrix.json': `${JSON.stringify(matrix, null, 2)}\n`,
      'CAPABILITY_MATRIX.md': matrixMarkdown(matrix),
      'PROFESSIONAL_USE_CASES.md': useCasesMarkdown(matrix),
    },
  };
}

function isCurrent(name, content) {
  let existing;
  try {
    existing = readFileSync(join(OUT, name), 'utf8');
  } catch {
    return false;
  }
  // Prettier may reflow the JSON: compare its data, not its layout.
  return name.endsWith('.json')
    ? JSON.stringify(JSON.parse(existing)) === JSON.stringify(JSON.parse(content))
    : existing === content;
}

function main() {
  const { files } = outputs();
  if (process.argv.includes('--check')) {
    const stale = Object.entries(files).filter(([name, content]) => !isCurrent(name, content));
    if (stale.length) {
      console.error(
        `Out of date: ${stale.map(([name]) => name).join(', ')}. Run build-matrix.mjs.`,
      );
      process.exitCode = 1;
    }
    return;
  }
  for (const [name, content] of Object.entries(files)) writeFileSync(join(OUT, name), content);
  console.log(`Wrote ${Object.keys(files).join(', ')} in docs/professional`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();

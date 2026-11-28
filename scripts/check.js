#!/usr/bin/env node
// Verificação estática e de artefatos (parte dos gates):
//  1. sintaxe de todo .js do projeto (node --check);
//  2. PRD cita R01..R13 e tem as seções obrigatórias;
//  3. cada feature do arquivo de estado tem spec, plano e contrato (com mapeamento);
//  4. todo caminho de relatório no arquivo de estado existe; feature "done" exige relatório.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const errors = [];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith('.js')) out.push(p);
  }
  return out;
}

// 1. sintaxe
const files = ['src', 'scripts', 'test'].filter((d) => existsSync(join(root, d))).flatMap((d) => walk(join(root, d)));
for (const f of files) {
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  } catch (err) {
    errors.push(`sintaxe: ${f}\n${err.stderr?.toString() ?? err.message}`);
  }
}

// 2. PRD
const prdPath = join(root, 'docs/PRD.md');
if (!existsSync(prdPath)) errors.push('PRD ausente: docs/PRD.md');
else {
  const prd = readFileSync(prdPath, 'utf8');
  for (let i = 1; i <= 13; i++) {
    const rule = `R${String(i).padStart(2, '0')}`;
    if (!prd.includes(rule)) errors.push(`PRD não cita ${rule}`);
  }
  for (const section of ['Grafo de dependências', 'Waves', 'Critérios cross-feature', 'Fora de escopo']) {
    if (!prd.includes(section)) errors.push(`PRD sem seção "${section}"`);
  }
}

// 3 e 4. estado e artefatos por feature
const statePath = join(root, 'docs/state.json');
if (!existsSync(statePath)) errors.push('arquivo de estado ausente: docs/state.json');
else {
  const state = JSON.parse(readFileSync(statePath, 'utf8'));
  for (const f of state.features ?? []) {
    for (const file of ['spec.md', 'plan.md', 'contract.md']) {
      if (!existsSync(join(root, f.dir, file))) errors.push(`${f.id}: falta ${f.dir}/${file}`);
    }
    const contract = join(root, f.dir, 'contract.md');
    if (existsSync(contract) && !/Mapeamento/i.test(readFileSync(contract, 'utf8'))) {
      errors.push(`${f.id}: contrato sem seção de mapeamento`);
    }
    if (f.latestReport && !existsSync(join(root, f.latestReport))) {
      errors.push(`${f.id}: relatório não encontrado: ${f.latestReport}`);
    }
    if (f.status === 'done' && !f.latestReport) errors.push(`${f.id}: status done sem relatório`);
  }
}

if (errors.length) {
  console.error(`check FALHOU (${errors.length}):\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log(`check ok: ${files.length} arquivos .js, PRD e artefatos conferidos`);

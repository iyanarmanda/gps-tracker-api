import { Project, Scope } from 'ts-morph';
import * as fs from 'fs';
import * as path from 'path';

const project = new Project({
  tsConfigFilePath: path.resolve(process.cwd(), 'tsconfig.json'),
});

const sourceFiles = project.getSourceFiles([
  'src/**/*.controller.ts',
  'src/**/*.service.ts',
  'src/**/*.repository.ts',
  '!src/**/*.spec.ts',
  '!src/**/health*.ts',
]);

function collapseBraces(text: string): string {
  let result = '';
  let depth = 0;
  for (const ch of text) {
    if (ch === '{') {
      if (depth === 0) result += '{ ... }';
      depth++;
    } else if (ch === '}') {
      depth--;
    } else if (depth === 0) {
      result += ch;
    }
  }
  return result;
}

function collapseLongGenerics(text: string, maxInnerLen = 45): string {
  let result = '';
  let depth = 0;
  let buffer = '';

  for (const ch of text) {
    if (ch === '<') {
      if (depth === 0) {
        buffer = '';
      } else {
        buffer += ch;
      }
      depth++;
    } else if (ch === '>') {
      depth--;
      if (depth === 0) {
        result += buffer.length > maxInnerLen ? '' : `<${buffer}>`;
      } else {
        buffer += ch;
      }
    } else if (depth > 0) {
      buffer += ch;
    } else {
      result += ch;
    }
  }
  return result;
}

function cleanType(rawType: string): string {
  const noImports = rawType.replace(/import\([^)]+\)\./g, '');
  const noObjects = collapseBraces(noImports);
  return collapseLongGenerics(noObjects);
}

const knownClasses = new Set<string>();
for (const file of sourceFiles) {
  for (const cls of file.getClasses()) {
    const name = cls.getName();
    if (name) knownClasses.add(name);
  }
}

const lines: string[] = [
  '@startuml',
  'title C4 Level 4 (Code) - NestJS Backend Class Diagram',
  'top to bottom direction',
  'skinparam classAttributeIconSize 0',
  'skinparam linetype ortho',
  'skinparam nodesep 40',
  'skinparam ranksep 40',
  '',
];

const relations = new Set<string>();

for (const file of sourceFiles) {
  for (const cls of file.getClasses()) {
    const className = cls.getName();
    if (!className) continue;

    const decorators = cls.getDecorators().map((d) => d.getName());
    let stereotype = '';
    if (decorators.includes('Controller')) stereotype = ' <<Controller>>';
    else if (decorators.includes('Injectable')) stereotype = ' <<Injectable>>';

    lines.push(`class ${className}${stereotype} {`);

    for (const prop of cls.getProperties()) {
      if (prop.getScope() === Scope.Private) continue;
      const propName = prop.getName();
      const type = cleanType(prop.getType().getText(prop));
      lines.push(`  + ${propName}: ${type}`);
    }

    for (const method of cls.getMethods()) {
      if (method.getScope() === Scope.Private) continue;
      const methodName = method.getName();
      const params = method
        .getParameters()
        .map((p) => `${p.getName()}: ${cleanType(p.getType().getText(p))}`)
        .join(', ');
      const returnType = cleanType(method.getReturnType().getText(method));
      lines.push(`  + ${methodName}(${params}): ${returnType}`);
    }

    lines.push('}', '');

    const ctor = cls.getConstructors()[0];
    if (ctor) {
      for (const param of ctor.getParameters()) {
        const paramType = cleanType(param.getType().getText(param));
        if (knownClasses.has(paramType) && paramType !== className) {
          relations.add(`${className} --> ${paramType} : injects`);
        }
      }
    }
  }
}

if (knownClasses.has('AuthService') && knownClasses.has('DevicesController')) {
  relations.add('AuthService -[hidden]down- DevicesController');
}

lines.push(...Array.from(relations), '', '@enduml');

fs.mkdirSync(path.resolve(process.cwd(), 'docs'), { recursive: true });
const outPath = path.resolve(process.cwd(), 'docs/c4-level4-code.puml');
fs.writeFileSync(outPath, lines.join('\n'), 'utf-8');
console.log(`C4 Level 4 Class Diagram created at: ${outPath}`);

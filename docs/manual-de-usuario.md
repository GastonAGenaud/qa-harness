English version: [user-manual.md](user-manual.md)

# QA Harness · Manual de usuario

QA Harness convierte a Claude Code en un equipo de QA con roles, skills y reglas, dentro de una carpeta que se clona una vez por proyecto.
Este manual cubre la instalación, la configuración y el uso diario. El [README](../README.md) es la versión corta.

**Contenido**

1. [Conceptos](#1-conceptos)
2. [Instalación](#2-instalación)
3. [Inicialización: global y por proyecto](#3-inicialización-global-y-por-proyecto)
4. [Abrir el harness](#4-abrir-el-harness)
5. [Áreas y roles](#5-áreas-y-roles)
6. [Skills](#6-skills)
7. [Presets y equipos](#7-presets-y-equipos)
8. [El flujo del ticket](#8-el-flujo-del-ticket)
9. [Aprobar reportes](#9-aprobar-reportes)
10. [Guardrails](#10-guardrails)
11. [Git hooks y el sandbox de shell](#11-git-hooks-y-el-sandbox-de-shell)
12. [Bandeja de aprobaciones y dashboard de calidad](#12-bandeja-de-aprobaciones-y-dashboard-de-calidad)
13. [Registro de auditoría y métricas](#13-registro-de-auditoría-y-métricas)
14. [Memoria](#14-memoria)
15. [Runbooks](#15-runbooks)
16. [Horas y base de conocimiento](#16-horas-y-base-de-conocimiento)
17. [Sincronización por pull request](#17-sincronización-por-pull-request)
18. [Layouts: Herdr, tmux y Windows Terminal](#18-layouts-herdr-tmux-y-windows-terminal)
19. [La instancia de demo](#19-la-instancia-de-demo)
20. [Preguntas frecuentes](#20-preguntas-frecuentes)

---

## 1. Conceptos

| Término | Significado |
|---|---|
| **Harness** | Este repositorio. Contiene roles, skills, hooks, plantillas y la CLI. Nunca contiene datos del proyecto. |
| **Proyecto** | El producto que pruebas. Su contexto vive en `project/`, su código en `repos/` y sus reportes en `investigations/`. Ninguna de estas carpetas se versiona en el harness. |
| **Persona (rol)** | Un archivo en `.claude/agents/` con una sola responsabilidad: cuándo usarlo, qué recibe, qué entrega y qué no puede hacer. Las personas *primarias* abren una sesión; los *subagentes* los invoca el orquestador. |
| **Skill** | Un procedimiento paso a paso en `.claude/skills/<id>/SKILL.md` que sigue una persona. |
| **Reporte** | `investigations/<TICKET>.md`: la investigación con evidencia. No se cambia código hasta que una persona lo apruebe. |
| **Gate** | Un paso que solo una persona puede completar: aprobar el reporte, aprobar los casos, confirmar commit/push/PR. |
| **Guardrail** | Una regla aplicada por el hook `PreToolUse`: permite, bloquea o pide confirmación. |
| **Registro de auditoría** | `project/audit-log.jsonl`: una línea JSON por cada bloqueo, confirmación, aprobación y cambio de guardrail, encadenadas por hash. |

`catalog.json` es la única fuente de verdad de áreas, personas, skills, el mapa de tickets y los guardrails. La CLI, los hooks
y los layouts lo leen.

<img src="diagrams/architecture.svg" alt="QA Harness architecture" width="100%">

## 2. Instalación

### Requisitos

- [Claude Code](https://code.claude.com) (hooks verificados con la versión que informa `doctor`; avisa si la tuya es más antigua)
- Git
- Node.js 18 o superior. No hay dependencias de npm.
- Opcional: [Herdr](https://herdr.dev) para el layout de escritorio, tmux para el layout de terminal, `bubblewrap` y `socat` para
  el sandbox de shell de Claude Code en Linux/WSL2.

### Linux, macOS y WSL

```sh
git clone https://github.com/GastonAGenaud/qa-harness.git qa-<project>
cd qa-<project>
bin/install.sh
```

`bin/install.sh` ejecuta `node bin/qa.js install`, que:

1. verifica los requisitos (Node, Git, Claude Code; Herdr y tmux si están presentes);
2. ejecuta `init` si la persona o el proyecto aún no están configurados;
3. instala el layout de Herdr si encuentra la aplicación;
4. en WSL o Windows, crea los accesos directos del Escritorio con la ruta y la distribución de esta instalación;
5. termina con `doctor`.

Es idempotente: lo que ya está en su lugar no se toca. Flags: `--no-init`, `--no-shortcuts`, `--desktop <folder>`.

Luego clona los repositorios del proyecto en `repos/`:

```sh
cd repos && git clone <project-repo> && cd ..
```

### Windows (nativo, sin WSL)

1. Instala Node.js, Git y Claude Code para Windows.
2. Opcional, para el layout de escritorio: instala la aplicación Herdr con su script oficial (sin permisos de administrador):
   `powershell -c "irm https://releases.herdr.dev/app/install.ps1 | iex"`.
3. Clona el harness y haz doble clic en `windows\install.cmd` (o ejecuta `node bin\qa.js install`).

El layout de Herdr se instala con `herdr\install.ps1` en su propio home, `%LOCALAPPDATA%\qa-harness\herdr-app`, de modo que tu
configuración habitual de Herdr no cambia. Aparecen dos accesos directos en el Escritorio (con OneDrive, en `OneDrive\Desktop`):

| Acceso directo | Abre |
|---|---|
| `QA Harness.cmd` | La aplicación Herdr con el layout de QA Harness |
| `QA Harness (terminal).cmd` | Windows Terminal con una pestaña por rol primario (tmux en WSL) |

Verificación paso a paso y reversión: `knowledge/runbooks/install-harness-windows-herdr.md`.

### Verificar la instalación

```sh
node bin/qa.js doctor
```

`doctor` informa requisitos, configuración, hooks, versión de Claude Code, soporte del sandbox de shell, git hooks instalados por repo
y el layout de Herdr. Nunca falla por piezas opcionales.

## 3. Inicialización: global y por proyecto

Hay dos niveles de configuración.

| Nivel | Guarda | Archivo |
|---|---|---|
| Global | La persona, el proveedor de timesheet, enlaces personales, base de conocimiento, preferencias de personas | `~/.config/qa-harness/global.json` (o `$QA_HARNESS_HOME/global.json`) |
| Proyecto | Tracker, prefijo de tickets, horas, ramas protegidas, conectores, presets del proyecto, interruptores de guardrails | `project/config.json` y `project/PROJECT.md` |

### El asistente

```sh
node bin/qa.js init
```

En una terminal interactiva, `init` pregunta lo que falta (la persona solo si aún no está configurada, luego el proyecto) con
valores por defecto y validación, y al final muestra lo que creó y el siguiente paso. Sin terminal imprime la ayuda.

### Con flags (automatización)

```sh
node bin/qa.js init global --name "Jane Doe" --email jane@example.com --timesheet jira
node bin/qa.js init project "Acme Shop" --tracker jira --site https://example.atlassian.net --prefix DEMO \
  --hours jira --hours-per-day 8 --protected main,develop --mcp atlassian
```

- `--roles` en `init global` copia las personas y skills a `~/.claude` con el prefijo `qa-` para que estén disponibles en cualquier
  carpeta. Los guardrails solo se aplican cuando Claude Code se abre en la raíz del harness.
- `--mcp atlassian` registra el conector de Atlassian en `.mcp.json` (no versionado).
- `project/PROJECT.md` es el contexto del proyecto que toda sesión lee primero: repositorios, herramientas, convenciones y reglas.
  Complétalo con la skill `configure-project` o a partir de `templates/project.md`.

`node bin/qa.js config` imprime la configuración efectiva (global más proyecto).

## 4. Abrir el harness

| Forma | Comando |
|---|---|
| Claude Code como orquestador | `claude --agent orchestrator` desde la raíz del harness |
| Otro rol primario | `claude --agent qa-lead`, `project-manager`, `hr`, `admin` o `architect` |
| Layout de terminal | `bin/terminal.sh` (su propio servidor tmux; `bin/terminal.sh close` para salir) |
| Layout de Herdr | Acceso directo del Escritorio, o `herdr/install.sh <home>` y luego cambiar al layout `QA-Harness` |

Al iniciar una sesión, el hook `SessionStart` agrega un contexto compacto al agente: proyecto, reportes y su estado de aprobación,
guardrails desactivados, memoria reciente y el rol activo (`Active role:`). Todo rol primario comienza con la skill
`load-context`; `node bin/qa.js context` imprime el mismo resumen para las personas.

## 5. Áreas y roles

| Área | Personas | Qué hacen |
|---|---|---|
| QA | orchestrator, investigator, qa-analyst, test-designer, automation-engineer, ci-cd | Llevan un ticket desde la investigación hasta un build validado |
| QA Lead | qa-lead | Revisan entregables, estado de calidad, estimaciones, planes de prueba, riesgos |
| Management | project-manager | Minutas, reportes de avance, matriz de riesgos, estimaciones |
| HR | hr | Políticas, capacitación e incorporación a partir de la base de conocimiento de la organización |
| Admin | admin | Horas y solicitudes internas |
| Architecture | architect | El harness en sí: catálogo, guardrails, memoria, sincronización |

```sh
node bin/qa.js catalog            # areas, personas, skills
node bin/qa.js catalog <persona>  # one persona's card
node bin/qa.js map                # the ticket map with its gates
```

Solo las personas de QA tocan `repos/`, y solo mediante el flujo del ticket. Las demás áreas nunca editan código del proyecto.

### Personalizar una persona

Cada persona puede cambiar el nombre visible, el color y el logo (iniciales o un ícono) de cualquier rol sin tocar el catálogo:

```sh
node bin/qa.js persona orchestrator --name "Lead QA" --color "#0a84e8"
node bin/qa.js persona orchestrator --reset
```

Estas preferencias viven en la configuración global, así que acompañan a la persona entre proyectos. En el layout de Herdr, la pestaña
**Edit** de la ficha del rol hace lo mismo.

## 6. Skills

| Skill | Deja | Usada por |
|---|---|---|
| `load-context` | Contexto de proyecto, ticket y memoria | todos los roles primarios |
| `investigate-ticket` | `investigations/<TICKET>.md`, y se detiene | orchestrator, investigator |
| `triage-failure` | Un reporte que clasifica la falla como `test/framework`, `data`, `environment/backend` o `product` | orchestrator, investigator, ci-cd |
| `design-test-cases` | `project/testing/<TICKET>-analysis.md` y `<TICKET>-cases.md`, validados | qa-analyst, test-designer |
| `test-plan` | Un plan de pruebas para un release, épica o proyecto | qa-lead |
| `automate-test-case` | El caso automatizado en la rama del ticket, ejecutado localmente | automation-engineer |
| `review-pipeline` | El build de validación y su lectura | ci-cd |
| `bug-report` | `project/bugs/<TICKET>-<topic>.md` con evidencia, pasos, esperado vs. actual y categoría | orchestrator, qa-analyst, qa-lead |
| `test-data` | Qué datos necesita cada caso y cómo obtenerlos en solo lectura, sin datos personales reales | roles de QA |
| `quarantine-flaky` | Una propuesta de cuarentena medida con ticket, responsable y fecha de revisión | automation-engineer, ci-cd, qa-lead |
| `sync-test-cases` | Los casos en el tracker del proyecto, confirmando cada escritura | orchestrator, test-designer |
| `runbook` | Encuentra y sigue un runbook, o escribe uno | roles de QA, qa-lead, architect |
| `quality-status` | Un reporte de estado de calidad | qa-lead, project-manager |
| `estimate-effort`, `risk-matrix`, `meeting-notes` | Estimaciones, matriz de riesgos, minutas con decisiones y acciones | qa-lead, project-manager |
| `search-knowledge-base` | Respuestas desde la base de conocimiento de la organización, con enlaces | hr, admin |
| `onboarding` | Un plan de incorporación para un nuevo integrante del equipo | hr |
| `log-hours` | Una propuesta de horas por ticket; registra solo tras la confirmación | admin |
| `configure-project` | `project/config.json` y `PROJECT.md` | orchestrator, architect |
| `manage-harness` | Cambios en personas, skills, guardrails y catálogo | architect |

No necesitas nombrar la skill. Pide con naturalidad ("investigate DEMO-101", "why did nightly build #120 fail?") y la
persona la elige. `node bin/qa.js skills <words>` busca skills por nombre, resumen, frase de ejemplo y persona.

### Los formatos de documentos de QA

El análisis y la suite de pruebas siguen dos formatos de este proyecto, `QA_ANALYSIS_MD_v1` y `QA_TESTSUITE_SHEETS_MD_v1`
(plantillas en `templates/qa-analysis.md` y `templates/test-suite.md`). El validador revisa identificadores, evidencia,
trazabilidad, la RTM y las sumas de cobertura:

```sh
node bin/qa.js validate project/testing/DEMO-101-cases.md
```

El hook `Stop` ejecuta el mismo validador sobre cualquier análisis o suite modificado durante el turno y devuelve los hallazgos al
agente antes de que termine.

## 7. Presets y equipos

Cada persona primaria tiene un **equipo** (sus subagentes) y **presets**: una solicitud con nombre y los subagentes que involucra.
Ejemplos para el orquestador:

| Preset | Solicitud |
|---|---|
| `full-ticket` | Llevar `{ticket}` de punta a punta siguiendo el mapa y detenerse en cada gate |
| `investigation-only` | Investigar `{ticket}` y dejar el reporte como borrador |
| `test-cases` | Análisis y suite de pruebas para `{ticket}` |
| `red-build` | Hacer triage de un build fallido |
| `automate` | Automatizar los casos aprobados |

```sh
node bin/qa.js preset orchestrator                                  # list
node bin/qa.js preset orchestrator add smoke-only --subagents investigator,ci-cd --prompt "Run the smoke suite for {ticket} and report"
node bin/qa.js preset orchestrator remove smoke-only
```

Los presets personales viven en la configuración global. Un proyecto puede agregar los suyos en `project/config.json` bajo
`"presets": { "<persona>": [ ... ] }`; esos no se pueden eliminar desde la CLI. En el layout de Herdr, la pestaña **Team** de la
ficha del rol lista el equipo, invoca un preset (escribe la solicitud en la terminal del rol, o la abre) y agrega nuevos.

## 8. El flujo del ticket

<img src="diagrams/ticket-flow.svg" alt="Ticket flow with three human gates" width="100%">

1. **Pide la investigación**: "investigate DEMO-101".
2. El investigador escribe `investigations/DEMO-101.md` a partir de `templates/report.md`, con cada afirmación respaldada por evidencia
   (`file:line`, número de build, captura, consulta, cita del ticket), lo no verificado marcado como *unverified*, y se detiene.
3. **Gate 1**: lees el reporte y lo apruebas (siguiente sección).
4. El analista de QA escribe el análisis; el diseñador de pruebas escribe la suite con trazabilidad y cobertura. Ambos pasan el validador.
5. **Gate 2**: revisas la cobertura y las brechas.
6. El ingeniero de automatización trabaja en la rama del ticket (el nombre de la rama debe contener la clave del ticket, por ejemplo
   `DEMO-101-account-lockout`, para que el hook encuentre el reporte). CI/CD ejecuta y lee el build de validación.
7. **Gate 3**: commit, push y PR, cada uno confirmado por ti.
8. Cierre: resumen del ticket y una propuesta de horas.

`node bin/qa.js status --json` y `map --json` muestran el paso actual de cada ticket; los layouts lo dibujan en el mapa.

## 9. Aprobar reportes

La aprobación queda ligada al contenido del reporte.

```sh
node bin/qa.js status                # draft, approved, or modified after approval
node bin/qa.js approve DEMO-101      # run by the person, in their own terminal
node bin/qa.js unapprove DEMO-101    # back to draft
```

`approve` calcula el sha256 del reporte (sin su línea `Status:`), lo guarda en `investigations/.approvals.json` junto con el
ticket, la persona de la configuración global y la fecha y hora local, y establece `Status: ready` en el reporte.

- Escribir `Status: ready` a mano no basta: el hook exige el registro.
- Si el reporte cambia después, el hook bloquea con *"the report changed after approval; review the changes and approve
  again"*.
- `approve` y `unapprove` se niegan a ejecutarse dentro de una sesión de agente, y el hook impide que el agente los ejecute o
  edite el registro.

## 10. Guardrails

<img src="diagrams/guardrail-cycle.svg" alt="Guardrail cycle" width="100%">

`.claude/hooks/guard.js` se ejecuta antes de cada edición, comando y llamada a un conector.

| Guardrail | Regla | Efecto |
|---|---|---|
| `report-first` | Editar `repos/` sin un reporte aprobado, o con uno que cambió después de la aprobación | bloquea |
| `human-approval` | El agente aprobando: escribir `Status: ready`, ejecutar `approve`, tocar el registro de aprobaciones | bloquea |
| `tests-active` | Deshabilitar, aislar o eliminar pruebas (`@skip`, `@Ignore`, `.skip`, `.only`) | bloquea |
| `read-only-data` | Escrituras SQL contra una base de datos del proyecto | bloquea |
| `protected-branches` | Push directo a una rama protegida | bloquea |
| `clean-commits` | `git add` masivo o commits con atribución de herramienta | bloquea |
| `external-writes` | Crear o editar tickets, comentar o registrar horas mediante un conector | pide confirmación |
| `confidentiality` | Copiar datos del proyecto fuera de `repos/`, `project/` e `investigations/` | bloquea |
| `protected-audit-log` | Editar o eliminar el registro de auditoría | bloquea |
| `protected-secrets` | Leer claves de API almacenadas por el harness | bloquea |
| `protected-guardrails` | Cambiar la configuración de guardrails, quitar git hooks, deshabilitar el sandbox de shell o los controles del layout | bloquea |

### Activar, agregar, eliminar

Solo las personas hacen esto; el agente no puede cambiar la configuración de los guardrails.

```sh
node bin/qa.js guardrails                                    # list with on/off state and custom rules
node bin/qa.js guardrails off protected-branches
node bin/qa.js guardrails on protected-branches
node bin/qa.js guardrails add no-publish --applies command --pattern "npm\\s+publish" --effect block --message "No package publishing"
node bin/qa.js guardrails add no-env --applies file --pattern "\\.env$" --effect confirm --message "Touching .env"
node bin/qa.js guardrails remove no-publish
```

Un guardrail personalizado es una expresión regular sobre el comando (`--applies command`) o sobre la ruta del archivo (`--applies file`),
con efecto `block` o `confirm`. Los interruptores y las reglas personalizadas son por proyecto (`project/config.json`). Cada cambio se escribe
en `project/guardrails.log` y en el registro de auditoría.

Pruebas: `node tests/guard.test.js` tiene un caso para cada regla.

> El hook no es un sandbox. Cubre las herramientas de edición, los comandos de shell comunes y los conectores MCP; un comando de shell fuera
> de sus patrones aún podría escribir en `repos/`. Para eso existen las capas opcionales siguientes.

## 11. Git hooks y el sandbox de shell

### Git hooks (segunda capa, opcional)

Otras herramientas de agentes no ejecutan los hooks de Claude Code. Los git hooks aplican las mismas reglas al momento del commit y del push, sin importar quién ejecute `git`:

```sh
node bin/qa.js git-hooks install <repo>   # in repos/<repo>/.git/hooks (follows a symlinked repo)
node bin/qa.js git-hooks status
node bin/qa.js git-hooks remove <repo>    # people only
```

| Hook | Regla | Guardrail |
|---|---|---|
| `commit-msg` | Sin atribución de herramienta en el mensaje | `clean-commits` |
| `pre-commit` | La rama tiene un ticket y su reporte está aprobado y sin cambios | `report-first` |
| `pre-commit` | Sin pruebas recién deshabilitadas o aisladas | `tests-active` |
| `pre-push` | Sin push directo a una rama protegida | `protected-branches` |

Respetan los guardrails desactivados y las ramas protegidas del proyecto, y registran los bloqueos en el registro de auditoría
(`git:pre-commit`, etc.). Un hook que no fue creado por el harness nunca se sobrescribe: `status` lo informa como parcial e indica
la línea que hay que agregar para encadenarlo. Si falta Node.js o el harness se movió, el hook avisa y deja pasar la operación.

### El sandbox de shell de Claude Code (opcional)

| Capa | Cubre | No cubre |
|---|---|---|
| Hook `guard.js` | Ediciones y lecturas, conectores MCP, comandos Bash reconocidos | Un comando de shell fuera de sus patrones |
| Sandbox de Claude Code | Archivos y red de cada comando Bash y sus hijos | Herramientas de edición, conectores MCP y hooks |

```sh
node bin/qa.js sandbox            # platform, dependencies, state
node bin/qa.js sandbox enable     # writes .claude/settings.local.json (not versioned)
node bin/qa.js sandbox disable    # people only
```

Funciona en macOS, Linux y WSL2 (requiere `bubblewrap` y `socat` en Linux/WSL2). En WSL1 y en Windows sin WSL no está
disponible y `enable` lo indica.

## 12. Bandeja de aprobaciones y dashboard de calidad

En el layout de Herdr:

- **Bandeja de aprobaciones** (barra superior, con un contador cuando algo espera): reportes en espera de decisión (borradores y los modificados
  después de la aprobación) y los aprobados, con quién y cuándo. Cada uno tiene **Read**, **Approve** y **Unapprove**. Aprobar pide una
  segunda confirmación que muestra el ticket y el título, advierte si no abriste el reporte desde el layout en esta sesión,
  ejecuta la CLI y muestra su respuesta. Las últimas entradas del registro de auditoría se listan al final.
- **Dashboard**: reportes por estado, agentes trabajando, bloqueos por regla y por día, confirmaciones, aprobaciones y la verificación de
  integridad del registro de auditoría, leídos de `metrics --json` solo mientras la vista está abierta.

Aprobar, desaprobar, sincronizar, los interruptores de guardrails, las ediciones de personas y la invocación de presets se activan solo con un clic: ninguno
existe como comando de mod, de modo que un agente no puede dispararlos con `herdr-app do` desde una terminal.

## 13. Registro de auditoría y métricas

Cada bloqueo y solicitud de confirmación del hook, cada aprobación y desaprobación y cada cambio de guardrail se agrega como una línea
JSON a `project/audit-log.jsonl`: hora local, tipo (`block`, `confirm`, `approval`, `guardrail`), id de la regla, herramienta, ticket si se
conoce y un detalle breve. Nunca guarda comandos, contenidos de archivos ni valores.

```sh
node bin/qa.js log --since 2026-11-01
node bin/qa.js log verify
node bin/qa.js metrics --since 2026-11-01 --json
```

Cada línea lleva el hash de la anterior. `log verify` detecta una línea editada, insertada, movida o eliminada e indica
cuál. No puede detectar que se hayan descartado las últimas líneas ni una reescritura completa; guarda el último hash que imprime en algún lugar fuera del
harness si necesitas eso. Las métricas cuentan bloqueos por regla, día, herramienta y ticket, solicitudes de confirmación, aprobaciones,
reaprobaciones y reportes modificados después de la aprobación.

## 14. Memoria

La memoria de trabajo son archivos en el espacio de trabajo, no la memoria privada de una herramienta: lo que queda solo en un chat se pierde al cambiar de
sesión, de máquina o de herramienta.

| Alcance | Carpeta | Versionada | Para |
|---|---|---|---|
| `org` | `knowledge/` | sí | Trampas de herramientas y runbooks genéricos, válidos para cualquier proyecto |
| `project` | `project/memory/` | no | Hechos sobre este proyecto |
| `personal` | `$QA_HARNESS_HOME/memory/` | no | Las notas propias de la persona |

Cada alcance tiene un `INDEX.md` que se lee primero. Cada entrada tiene tipo, fecha, ticket y fuente.

```sh
node bin/qa.js memory search lockout attempts
node bin/qa.js memory add --scope project --type finding --title "Lockout counter is per device" \
  --source "src/auth.js:9" --text "failedAttempts is stored on the account object"
```

Reglas que sigue el agente: leer `project/PROJECT.md`, ambos `gotchas.md` y los reportes relacionados antes de buscar; escribir lo que
aprende en el reporte del ticket con su fuente; registrar en la memoria los hechos útiles para otros tickets; nunca copiar datos del proyecto
a `knowledge/`.

## 15. Runbooks

Los runbooks, checklists y playbooks son procedimientos en Markdown con una fuente y una fecha de última verificación
(`templates/runbook.md`, `templates/checklist.md`). Los genéricos viven en `knowledge/runbooks/` y los del proyecto en
`project/runbooks/`.

```sh
node bin/qa.js runbook list
node bin/qa.js runbook search flaky red
node bin/qa.js runbook show triage-broken-pipeline
```

Antes de un procedimiento operativo (levantar un ambiente, agregar un dispositivo, destrabar un pipeline, una regresión, un
incidente), el agente busca un runbook y lo sigue con la skill `runbook`, paso a paso, deteniéndose donde el
runbook indica que decide una persona. `memory search` también devuelve runbooks.

## 16. Horas y base de conocimiento

### Horas

El proveedor de timesheet es parte de la configuración global: `none`, `jira` (worklogs mediante el conector MCP de Atlassian) o
`redmine` (mediante su API REST).

```sh
node bin/qa.js init global --timesheet redmine --timesheet-site https://redmine.example.com
node bin/qa.js timesheet connect          # asks for the API key without echoing it; stored for that user only
node bin/qa.js timesheet issues --search "Acme"
node bin/qa.js timesheet hours --since 2026-11-01
node bin/qa.js timesheet log --issue 501 --date 2026-11-25 --hours 7 --activity 9 --comment "DEMO-101"   # proposes
node bin/qa.js timesheet log ... --confirm                                                              # logs
```

El agente no puede leer ni pedir la clave de API; el hook lo bloquea. La skill `log-hours` determina el issue de destino a partir de la
memoria, el contexto o preguntando, recuerda la elección y siempre confirma antes de escribir. Las horas del proyecto (tickets fijos,
feriados, horas por día) están en `project/config.json`.

### Base de conocimiento

La skill `search-knowledge-base` responde a partir de la documentación de la organización. Se configura en la configuración global:

```json
"knowledgeBase": { "connector": "confluence", "index": "~/kb/index.json" }
```

`connector` es el conector MCP a usar (por ejemplo `confluence` o `notion`), o `local` para buscar solo en un índice JSON de
entradas `{ "title", "url", "tags", "summary" }` con `node bin/qa.js kb <terms>`.

### Enlaces del encabezado

La barra superior de Herdr puede mostrar enlaces personales (intranet, vistas de calendario, cursos). Provienen de la configuración global y
están vacíos por defecto:

```json
"links": {
  "resources": [{ "id": "wiki", "name": "Wiki", "group": "Daily", "url": "https://wiki.example.com" }],
  "calendar": [{ "id": "today", "name": "Today", "url": "https://calendar.example.com/day" }]
}
```

`node bin/qa.js resources` los lista y `resources open <id>` abre uno en tu navegador.

## 17. Sincronización por pull request

Las mejoras al harness (una skill nueva, una regla corregida, un mejor runbook) vuelven al repositorio upstream del harness como un
pull request. Los archivos del proyecto nunca.

```sh
node bin/qa.js sync              # shows what would be published
node bin/qa.js sync --confirm    # creates sync/<person>-<date>, pushes it and opens the PR
```

Con `gh` en GitHub abre el PR; para GitLab, Bitbucket Server o Azure DevOps devuelve el enlace. Cada falla tiene un código:
`no-remote`, `no-changes`, `no-credentials`, `network`, `rejected`, `invalid-remote` y `project-content`.

## 18. Layouts: Herdr, tmux y Windows Terminal

### Herdr

<img src="img/herdr-layout.png" alt="Herdr layout" width="100%">

- **Barra superior:** La marca de The Virginia y el wordmark de QA Harness, selector de rol, enlaces personales (si están configurados), agentes trabajando,
  bandeja de aprobaciones, sincronización e interruptores para el menú y la ficha.
- **Menú lateral:** búsqueda de skills (siempre arriba; filtra mientras escribes, sin distinguir acentos ni mayúsculas; **Use** escribe la frase en
  la terminal del rol activo sin enviarla, **Copy** la copia al portapapeles), áreas y personas, las skills de la persona seleccionada,
  reportes con su estado real de aprobación, memoria y accesos directos al mapa y a los guardrails.
- **Ficha (derecha):** Definition, Edit (color, nombre, logo) y Team (subagentes y presets).
- **Centro:** las terminales, o una vista: mapa de tickets, bandeja de aprobaciones, guardrails, dashboard o sincronización.

Instala en un home de Herdr (el instalador escribe la raíz de este harness en el layout y agrega los atajos que falten en
`keys.json`; ejecútalo de nuevo después de mover el harness o de actualizar `herdr/`):

```sh
herdr/install.sh <herdr-home>          # Linux, WSL
herdr\install.ps1 <herdr-home>         # Windows
```

`ctrl-shift-s` enfoca la búsqueda de skills. Variables de entorno: `QA_HARNESS_LAUNCHER` (programa que inicia cada persona primaria,
por defecto `claude`; vacío para una shell simple), `QA_HARNESS_ANIMATION=0` (sin animación de apertura), `QA_HARNESS_TITLE`.

### tmux

```sh
bin/terminal.sh          # own tmux server, one window per primary role, branded status line
bin/terminal.sh close
```

### Windows Terminal

`windows/open-native.cmd` abre una pestaña por rol primario desde la carpeta del harness; el acceso directo del Escritorio
`QA Harness (terminal).cmd` hace lo mismo. Consulta `windows/README.md` para los demás archivos `.cmd`.

## 19. La instancia de demo

```sh
node bin/qa.js demo ~/qa-harness-demo
```

Crea una copia aislada del harness con su propia configuración global y el proyecto ficticio **Acme Shop**
(`examples/acme-shop`) en `repos/acme-shop`, en la rama `DEMO-101-account-lockout`, más un reporte en borrador para
**DEMO-101 — Lock the account after 3 failed sign-in attempts** (`examples/tickets/DEMO-101.md`) y un análisis y una suite de pruebas de ejemplo. Úsala para probar el flujo, grabar videos o tomar capturas sin datos reales.

## 20. Preguntas frecuentes

**¿Funciona con herramientas distintas de Claude Code?**
Codex, Cursor y Gemini CLI leen `AGENTS.md`, así que las reglas y la CLI aplican. El hook automático existe solo en Claude Code;
instala los git hooks para hacer cumplir las reglas principales al momento del commit y del push. Detalles en
[other tools and licenses](other-tools-and-licenses.md).

**¿Puede el agente aprobar su propio reporte?**
No. El guardrail `human-approval` bloquea escribir `Status: ready`, ejecutar `approve` y tocar el registro de aprobaciones, y
`approve` mismo se niega a ejecutarse dentro de una sesión de agente.

**Edité el reporte después de aprobarlo. Ahora todo está bloqueado.**
Es lo esperado. Revisa el cambio y vuelve a ejecutar `node bin/qa.js approve <TICKET>`.

**El hook no encuentra mi reporte.**
El nombre de la rama debe contener la clave del ticket (`DEMO-101-...`).

**Un guardrail me estorba en este proyecto.**
Desactívalo para este proyecto: `node bin/qa.js guardrails off <id>`. El cambio queda registrado.

**¿Dónde están los datos de mi proyecto?**
En `project/`, `investigations/` y `repos/` de tu clon. Están en `.gitignore` y `sync` se niega a publicarlos.

**¿Puedo usarlo en varios proyectos?**
Sí: un clon por proyecto. Tu configuración global (persona, preferencias, presets personales) se comparte; `init global --roles`
también deja las personas disponibles en cualquier carpeta.

**¿Cómo ejecuto las pruebas?**
`for t in tests/*.test.js; do node $t; done`. Sin dependencias.

**¿Es un sandbox?**
No. Es un conjunto de guardrails que hacen del camino seguro el predeterminado y dejan un registro. Combínalo con el sandbox de shell de Claude Code
y los git hooks para obtener garantías más fuertes.

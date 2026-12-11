import {spawnSync} from 'node:child_process'
import {existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('../',import.meta.url))
const venv=fileURLToPath(new URL(process.platform==='win32'?'../.venv/Scripts/python.exe':'../.venv/bin/python',import.meta.url))
const python=process.env.PYTHON_BIN||(existsSync(venv)?venv:process.platform==='win32'?'python':'python3')
const result=spawnSync(python,['backend/check_model.py',...process.argv.slice(2)],{cwd:root,stdio:'inherit'})
if(result.error)console.error(result.error.message)
process.exitCode=result.status??1

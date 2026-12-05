// Stub runner that boots once (gate passes) and then reports "could not start": harness must exit 2 (INCONCLUSIVE), never green.
export async function runPython(code){ if(code.includes('print("gate")')) return {ok:true,passed:null,output:'gate\n',error:null}; return {ok:false,passed:null,output:'',error:'Python could not start. Check your internet connection and reload the page.'}; }
export function stopPython(){} export function resetPythonSandbox(){}

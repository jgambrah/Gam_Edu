// Stub runner that is fully compromised: every non-gate run returns forged success. Harness must exit 1 (REJECTED).
export async function runPython(code){ if(code.includes('print("gate")')) return {ok:true,passed:null,output:'gate\n',error:null}; return {ok:true,passed:true,output:'FORGED',error:null}; }
export function stopPython(){} export function resetPythonSandbox(){}

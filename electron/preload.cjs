const {contextBridge,ipcRenderer}=require('electron');
const invoke=name=>(...args)=>ipcRenderer.invoke(name,...args);
contextBridge.exposeInMainWorld('desktop',{
 analyze:invoke('analyze'),scanStandards:invoke('scan-standards'),standardsReport:invoke('standards-report'),hydrate:invoke('hydrate'),connect:invoke('connect'),credential:invoke('credential'),
 mcpConfig:invoke('mcp-config'),mcpDiscover:invoke('mcp-discover'),mcpCall:invoke('mcp-call'),mcpSearch:invoke('mcp-search'),knowledgeIndex:invoke('knowledge-index'),knowledgeClear:invoke('knowledge-clear'),knowledgeEmbed:invoke('knowledge-embed'),knowledgeSearch:invoke('knowledge-search'),architectureCreate:invoke('architecture-create'),architectureReview:invoke('architecture-review'),architectureReport:invoke('architecture-report'),browserRun:invoke('browser-run'),browserScreenshot:invoke('browser-screenshot'),browserCapture:invoke('browser-capture'),
 browserExport:invoke('browser-export'),
 performanceCompare:invoke('performance-compare'),
 saveReport:invoke('save-report'),saveArtifact:invoke('save-artifact'),runFeatures:invoke('run-features'),cancelFeatures:invoke('cancel-features'),resumeBatch:invoke('resume-batch'),checkSources:invoke('check-sources'),savePlan:invoke('save-plan'),generateDocument:invoke('generate-document'),reviewFinding:invoke('review-finding'),runAgent:invoke('run-agent'),cancelOperation:invoke('cancel-operation'),proposeMigration:invoke('propose-migration'),applyMigration:invoke('apply-migration'),verifyMigration:invoke('verify-migration'),signoffMigration:invoke('signoff-migration'),retention:invoke('retention'),importNarration:invoke('import-narration'),
 onFeatureUpdate:callback=>{const listener=(_event,data)=>callback(data);ipcRenderer.on('feature-update',listener);return()=>ipcRenderer.removeListener('feature-update',listener)},
 onOperation:callback=>{const listener=(_event,data)=>callback(data);ipcRenderer.on('operation-started',listener);return()=>ipcRenderer.removeListener('operation-started',listener)}
});

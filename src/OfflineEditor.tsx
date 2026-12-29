import {useState} from 'react';
import {Excalidraw,serializeAsJSON,exportToSvg} from '@excalidraw/excalidraw';
import type {ExcalidrawImperativeAPI} from '@excalidraw/excalidraw/types';
import '@excalidraw/excalidraw/index.css';
declare global{interface Window{EXCALIDRAW_ASSET_PATH:string}}
window.EXCALIDRAW_ASSET_PATH=new URL('./excalidraw/',document.baseURI).href;
export default function OfflineEditor({scene,onClose,notify}:{scene:string;onClose:()=>void;notify:(message:string)=>void}){
 const [api,setApi]=useState<ExcalidrawImperativeAPI|null>(null);
 async function save(svg=false){if(!api)return;try{const elements=api.getSceneElements(),appState=api.getAppState(),files=api.getFiles();const text=svg?(await exportToSvg({elements,appState,files})).outerHTML:serializeAsJSON(elements,appState,files,'local');const extension=svg?'svg':'excalidraw';if(window.desktop){if(await window.desktop.saveArtifact({text,extension}))notify('Edited diagram saved locally');}else{const url=URL.createObjectURL(new Blob([text],{type:svg?'image/svg+xml':'application/json'}));const a=document.createElement('a');a.href=url;a.download='traverse-edited.'+extension;a.click();URL.revokeObjectURL(url);}}catch(error){notify(error instanceof Error?error.message:String(error))}}
 return <section className="panel spaced"><div className="section-heading"><div><h2>Offline Excalidraw editor</h2><small>Local canvas and fonts · changes are manual drafts · export before closing</small></div><div className="action-row"><button disabled={!api} onClick={()=>save()}>Save edited scene</button><button disabled={!api} onClick={()=>save(true)}>Export edited SVG</button><button onClick={onClose}>Close editor</button></div></div><div className="embedded-editor"><Excalidraw initialData={{...JSON.parse(scene),scrollToContent:true}} excalidrawAPI={setApi} UIOptions={{canvasActions:{loadScene:false,saveToActiveFile:false,export:false}}} onLinkOpen={(_element,event)=>event.preventDefault()}/></div></section>;
}

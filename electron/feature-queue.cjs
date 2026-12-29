const {Worker}=require('node:worker_threads');
const path=require('node:path');
class FeatureQueue{
 constructor(emit){this.emit=emit;this.jobs=[];this.workers=new Map();this.limit=3;this.cancelled=false;}
 start(root,features,concurrency=3){
  if(this.workers.size||this.jobs.some(j=>j.state==='Queued'))throw Error('A feature batch is already active');
  this.cancelled=false;this.root=root;this.limit=Math.max(1,Math.min(3,Number(concurrency)||1));
  this.jobs=features.map(f=>({id:f.id,name:f.name,feature:f,state:'Queued',started:null,finished:null,result:null,error:null}));
  this.publish();this.pump();return this.snapshot();
 }
 snapshot(){return this.jobs.map(({feature,...job})=>job);}
 publish(){this.emit(this.snapshot());}
 pump(){
  if(this.cancelled)return;
  while(this.workers.size<this.limit){
   const job=this.jobs.find(j=>j.state==='Queued');if(!job)break;
   job.state='Running';job.started=new Date().toISOString();
   const worker=new Worker(path.join(__dirname,'feature-worker.cjs'),{workerData:{root:this.root,feature:job.feature},resourceLimits:{maxOldGenerationSizeMb:64}});
   this.workers.set(job.id,worker);
   const timer=setTimeout(()=>{job.error='30 second worker time limit exceeded';worker.terminate();},30000);
   const finish=(result,error)=>{
    if(this.workers.get(job.id)!==worker)return;
    clearTimeout(timer);this.workers.delete(job.id);
    if(job.state!=='Cancelled'){job.result=result;job.error=error;job.state=error?'Failed':'Completed';job.finished=new Date().toISOString();}
    this.publish();this.pump();
   };
   worker.once('message',message=>finish(message.result||null,message.error||null));
   worker.once('error',error=>finish(null,error.message));
   worker.once('exit',code=>{if(this.workers.get(job.id)===worker)finish(null,job.error||`Worker exited before a result (${code})`);});
  }
  this.publish();
 }
 cancel(){this.cancelled=true;for(const job of this.jobs)if(['Queued','Running'].includes(job.state)){job.state='Cancelled';job.finished=new Date().toISOString();}for(const worker of this.workers.values())worker.terminate();this.publish();}
}
module.exports={FeatureQueue};

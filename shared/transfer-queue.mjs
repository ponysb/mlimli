// A failed task frees its slot; retry retains its original destination and file.
export class TransferQueue {
  constructor(run, notify = () => {}, concurrency = 3) { this.run = run; this.notify = notify; this.limit = concurrency; this.tasks = []; this.running = 0; this.closed = false; }
  emit() { this.notify(this.tasks.map(({file, ...task}) => ({...task, name:file.name, size:file.size}))); }
  add(files, destination) {
    if (this.closed) return;
    for (const file of files) this.tasks.push({id:crypto.randomUUID(), file, destination, status:'queued', error:''});
    this.emit(); this.pump();
  }
  retry(id) { const task = this.tasks.find(t=>t.id===id); if (!this.closed && task?.status==='failed') {task.status='queued';task.error='';this.emit();this.pump();} }
  clear() { this.tasks = this.tasks.filter(t=>!['succeeded','cancelled'].includes(t.status));this.emit(); }
  cancel(id) { const task=this.tasks.find(t=>t.id===id);if(task?.status==='queued'||task?.status==='failed'){task.status='cancelled';this.emit();} }
  close() { this.closed=true;for(const t of this.tasks)if(t.status==='queued')t.status='cancelled';this.emit(); }
  pump() {
    while (!this.closed && this.running < this.limit) {
      const task=this.tasks.find(t=>t.status==='queued'); if(!task)break;
      task.status='running';this.running++;this.emit();
      Promise.resolve().then(()=>this.run(task)).then(()=>{task.status='succeeded';},error=>{task.status='failed';task.error=error.message||'上传失败';}).finally(()=>{this.running--;this.emit();this.pump();});
    }
  }
}

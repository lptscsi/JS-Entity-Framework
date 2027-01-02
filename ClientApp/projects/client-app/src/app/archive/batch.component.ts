import { Component, ElementRef, EventEmitter, Input, Output, ViewChild } from '@angular/core';
import { IFieldInfo } from 'jriapp-lib';
import { csv, download, parseCsv } from './interchange';
import { FieldDefinition } from './archive.service';
import { ArchiveService, Row, Section } from './archive.service';

export function typed(field:IFieldInfo, raw:string) {
  if(!raw.trim()){
    if(field.isNullable)return null;
    throw Error(field.fieldName+' is required');
  }
  switch(field.dataType){
    case 'Bool':
      if(!/^(true|false)$/i.test(raw))throw Error('Use true or false');
      return raw.toLowerCase()==='true';
    case 'Integer': case 'Float': case 'Decimal':
      if(!/^[+-]?\d+(\.\d+)?$/.test(raw)||!Number.isFinite(+raw)||
        (field.dataType==='Integer'&&!Number.isSafeInteger(+raw)))throw Error('Invalid number');
      return +raw;
    case 'Date': case 'DateTime': {
      const date=new Date(raw.length===10?raw+'T00:00':raw);
      if(!(field.dataType==='Date'?/^\d{4}-\d\d-\d\d$/:/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?$/).test(raw)
        ||!Number.isFinite(date.valueOf())||new Date(raw.slice(0,10)).toISOString().slice(0,10)!==raw.slice(0,10))
        throw Error('Invalid ISO date');
      return date;
    }
    default:
      if(field.maxLength>0&&raw.length>field.maxLength)throw Error('Too long');
      return raw;
  }
}

export interface ChangeLine {
  id:string;
  revision?:number;
  row?:Row;
  values:Record<string,unknown>;
  error?:string;
  state?:string;
}

export async function execute(lines:ChangeLine[],size:number,submit:(part:ChangeLine[])=>Promise<void>){
  const pending=lines.filter(line=>!line.state);
  for(let i=0;i<pending.length;i+=size){
    const part=pending.slice(i,i+size);
    try {
      await submit(part);
      part.forEach(line=>line.state='Committed');
    }catch(e){
      part.forEach(line=>line.state='Failed or unconfirmed');
      throw e;
    }
  }
}

@Component({
  selector:'archive-batch',standalone:false,templateUrl:'./batch.component.html',
  styles:[`
    dialog{width:min(94vw,54rem);max-height:85vh;color:inherit;background:var(--surface-card);border:1px solid var(--surface-border);border-radius:1rem}
    dialog::backdrop{background:#10243877}
    header,section{display:flex;align-items:center;gap:.6rem;flex-wrap:wrap;margin-bottom:1rem}
    header{justify-content:space-between}
    h2{margin:0}
    select,input,button{padding:.55rem;border:1px solid var(--surface-border);border-radius:.4rem;background:var(--surface-ground);color:inherit;max-width:100%}
    button:enabled{cursor:pointer;color:var(--primary-color)}
    button:disabled{opacity:.55}
    article{max-height:38vh;overflow:auto}
    p{overflow-wrap:anywhere}
    [role=alert]{color:#be4927}
    code{white-space:pre-wrap}
  `]
})
export class BatchComponent {
  @Input() section!:Section;
  @Input() fields:IFieldInfo[]=[];
  @Input() rows:Row[]=[];
  @Input() selected!:Set<string>;
  @Output() closed=new EventEmitter<boolean>();
  @ViewChild('modal') modal!:ElementRef<HTMLDialogElement>;
  field!:IFieldInfo;
  action='Edit';
  raw='';
  edge?:Section;
  choices:{id:string,label:string}[]=[];
  target='';
  lines:ChangeLine[]=[];
  busy=false;
  attempted=false;
  error='';
  constructor(public store:ArchiveService){}
  get chosen(){return this.rows.filter(row=>this.selected.has(row['Id']));}
  get definition(){return this.store.definitions.find(d=>d.Id===this.section.typeId)!;}
  get mapping():FieldDefinition[]{return (JSON.parse(this.definition.Fields) as FieldDefinition[]).filter(f=>!!f.fieldId);}
  exportRows(){
    download(new Blob([csv([this.mapping.map(f=>f.fieldId),...this.chosen.map(r=>this.mapping.map(f=>r[f.fieldName]))])],
      {type:'text/csv;charset=utf-8'}),'records.csv');
  }
  async bundle(){
    this.busy=true;
    try{
      const response=await fetch(this.store.url+'/bundle/'+this.section.typeId,{
        method:'POST',headers:{'Content-Type':'application/json','X-Archive-Persona':this.store.persona},
        body:JSON.stringify(this.chosen.map(r=>r['Id']))
      });
      if(!response.ok)throw Error('ZIP unavailable ('+response.status+'). Check permissions and the 25 MiB limit.');
      download(await response.blob(),'documents.zip');
    }catch(e){this.error=String(e);}
    finally{this.busy=false;}
  }
  async importFile(file?:File){
    if(!file||!this.store.canEdit)return;
    this.action='Create';
    this.edge=undefined;
    this.reset();
    this.busy=true;
    try{
      if(file.size>2*1024*1024)throw Error('Maximum CSV size is 2 MiB');
      const {headers,rows}=parseCsv(await file.text());
      const mapping=this.mapping;
      const names=headers.map(h=>mapping.find(f=>f.fieldId===h||f.fieldName===h)?.fieldName);
      if(names.includes(undefined)||new Set(names).size!==names.length)throw Error('Unknown or repeated field');
      for(const row of rows){
        const line:ChangeLine={id:'Line '+row.line,values:{}};
        this.lines.push(line);
        try{
          if(row.cells.length!==headers.length)throw Error('Unexpected column count');
          for(const field of this.fields){
            line.values[field.fieldName]=typed(field,row.cells[names.indexOf(field.fieldName)]??'');
          }
        }catch(e){line.error=String(e);}
      }
    }catch(e){this.error=String(e);}
    finally{this.busy=false;}
  }
  get edges(){return this.store.links.filter(s=>s.link?.SourceId===this.section.typeId || s.link?.TargetId===this.section.typeId);}
  get incoming(){return this.edge?.link?.SourceId!==this.section.typeId;}
  get size(){return this.edge?1:20;}
  get valid(){return this.lines.length>0&&this.lines.every(line=>!line.error);}
  ngAfterViewInit(){this.modal.nativeElement.showModal();}
  ngOnInit(){this.field=this.fields[0];}
  reset(){
    this.lines=[];
    this.error='';
  }
  async pick(){
    this.reset();
    this.target='';
    this.choices=[];
    if(!this.edge)return;
    const id=this.incoming?this.edge.link!.SourceId:this.edge.link!.TargetId;
    this.busy=true;
    try{this.choices=(await this.store.pick(this.store.records.find(s=>s.typeId===id)!,this.raw)).choices;}
    catch(e){this.error=String(e);}
    finally{this.busy=false;}
  }
  async preview(){
    this.reset();
    if(!this.store.canEdit)return;
    this.busy=true;
    try{
      for(const row of this.chosen){
        const id=row['Id'];
        const line:ChangeLine={row,id,revision:row['Revision'],values:{}};
        this.lines.push(line);
        try{
          if(this.action==='Edit'){
            const value=typed(this.field,this.raw);
            line.values[this.field.fieldName]=value;
            if(String(row[this.field.fieldName])===String(value))line.error='Unchanged';
          }else{
            if(!this.edge||!this.target)throw Error('Choose a relationship and endpoint');
            line.values=this.incoming?{SourceId:this.target,TargetId:id}:{SourceId:id,TargetId:this.target};
            const page=await this.membership(line);
            const junction=page.ctx.rows[0] as Row;
            if(junction)line.revision=junction['Revision'];
            page.ctx.dispose();
            if(Boolean(junction)===(this.action==='Link'))line.error=junction?'Already linked':'No link';
          }
        }catch(e){line.error=String(e);}
      }
    }finally{this.busy=false;}
  }
  private membership(line:ChangeLine){
    return this.store.request({section:this.edge!,label:'',search:'',size:1},false,undefined,undefined,line.values as Record<string,string>);
  }
  async confirm(){
    if(!this.valid||this.attempted||this.busy||!this.store.canEdit)return;
    this.busy=this.attempted=true;
    try{
      await execute(this.lines,this.size,async part=>{
        if(!this.edge)return this.store.submitRows(this.section,part);
        const line=part[0];
        const page=await this.membership(line);
        try{
          const edge=page.ctx.rows[0] as Row;
          if(this.action==='Link'?!!edge:!edge||edge['Revision']!==line.revision)
            throw Error('Membership changed. Review again.');
          await this.store.save(this.edge,edge,this.action==='Unlink',line.values,page.ctx);
        }finally{page.ctx.dispose();}
      });
    }catch(e){
      this.error=String(e)+' Close to reload. Check unconfirmed rows before selecting outstanding changes again.';
    }finally{this.busy=false;}
  }
}

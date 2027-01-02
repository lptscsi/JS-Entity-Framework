import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';

interface Attachment { id:string; name:string; size:number; type:string; sha256:string; }

@Component({
  selector:'archive-attachment',
  standalone:false,
  templateUrl:'./attachment.component.html',
  styleUrls:['./attachment.component.scss']
})
export class AttachmentComponent implements OnChanges, OnDestroy {
  @Input({required:true}) url!: string;
  @Input({required:true}) revision!: number;
  @Input() schema?: number;
  @Input() persona?: string;
  @Output() changed = new EventEmitter<void>();
  file?: Attachment;
  pending?: File;
  message='';
  busy=false;
  preview='';
  text='';
  pdf?: SafeResourceUrl;
  private request = new AbortController();
  constructor(private sanitizer:DomSanitizer) {}
  get download() {return this.url+'/'+this.file?.id+'?revision='+this.revision;}
  release() {
    this.request.abort();
    this.busy=false;
    if(this.preview)URL.revokeObjectURL(this.preview);
    this.preview=this.text='';
    this.pdf=undefined;
  }
  ngOnDestroy(){this.release();}
  async ngOnChanges() {
    this.release();
    this.file=this.pending=undefined;
    this.message='Checking attachment...';
    this.request=new AbortController();
    const signal=this.request.signal;
    try {
      const result=await fetch(this.url+'?revision='+this.revision,{signal});
      if(!result.ok)throw Error();
      const file=result.status===204?undefined:await result.json();
      if(signal.aborted)return;
      this.file=file;
      this.message=file?'':'No attachment';
    } catch { if(!signal.aborted)this.message='Unable to check attachment.'; }
  }
  choose(file?:File) {
    if(!file || this.busy)return;
    this.pending=undefined;
    if(!file.size || file.size>10485760 || !/\.(pdf|png|jpe?g|txt)$/i.test(file.name)
       || /[\\/<>:"|?*\x00-\x1f]/.test(file.name)) {
      this.message='Choose a non-empty PDF, PNG, JPEG or text file up to 10 MiB with a plain name.';
      return;
    }
    this.pending=file;
    this.message=this.file?'Confirm replacement. Earlier revisions keep their files.':'Confirm attachment.';
  }
  cancel() {
    const uploading=this.pending && this.busy;
    this.release();
    this.pending=undefined;
    this.message=uploading?'Stopped waiting. Refresh to check whether the upload committed.':'';
  }
  async upload() {
    if(!this.pending || !this.schema || this.busy)return;
    this.release();
    this.request=new AbortController();
    const signal=this.request.signal;
    this.busy=true;
    this.message='Uploading...';
    try {
      const params=new URLSearchParams({revision:String(this.revision),schema:String(this.schema),name:this.pending.name});
      const headers = new Headers({'Content-Type':'application/octet-stream'});
      if(this.persona)headers.set('X-Archive-Persona',this.persona);
      const response=await fetch(this.url+'?'+params,{method:'POST',headers,body:this.pending,signal});
      if(signal.aborted)return;
      if(!response.ok){
        this.message=response.status===409?'Record changed. Refresh and review before retrying.':'Upload rejected. Check the file format and size.';
        return;
      }
      this.pending=undefined;
      this.message='Uploaded.';
      this.changed.emit();
    } catch {if(!signal.aborted)this.message='Check the current revision before retrying.';}
    finally {if(!signal.aborted)this.busy=false;}
  }
  async show() {
    this.release();
    this.request=new AbortController();
    const signal=this.request.signal;
    this.busy=true;
    this.message='Loading preview...';
    try {
      const response=await fetch(this.download,{signal});
      if(!response.ok)throw Error(response.status===409?'Integrity check failed.':'File unavailable.');
      const bytes=await response.blob();
      if(signal.aborted)return;
      if(this.file?.type==='text/plain'){
        const text=await bytes.slice(0,65536).text();
        if(signal.aborted)return;
        this.text=text;
        this.message=bytes.size>65536?'Showing the first 64 KiB.':'';
      }else{
        this.preview=URL.createObjectURL(bytes);
        if(this.file?.type==='application/pdf')this.pdf=this.sanitizer.bypassSecurityTrustResourceUrl(this.preview);
        this.message='';
      }
    } catch(e) {if(!signal.aborted)this.message=(e as Error).message;}
    finally {if(!signal.aborted)this.busy=false;}
  }
}

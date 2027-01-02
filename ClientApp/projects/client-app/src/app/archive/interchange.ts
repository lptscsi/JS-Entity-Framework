export function csv(rows:unknown[][]){
  return '\ufeff'+rows.map(row=>row.map(value=>{
    let text=value instanceof Date?value.toISOString().slice(0,19):String(value??'');
    if(/^(\s*[=+@-]|[\t\r\n])/.test(text))text="'"+text;
    return '"'+text.replace(/"/g,'""')+'"';
  }).join(',')).join('\r\n');
}

export function parseCsv(input:string){
  const rows:{line:number,cells:string[]}[]=[];
  let cells:string[]=[],value='',quoted=false,closed=false,line=1,start=1;
  const text=input.replace(/^\ufeff/,'').replace(/\r\n?/g,'\n');
  for(let i=0;i<=text.length;i++){
    const c=text[i]??'\n';
    if(quoted){
      if(c==='"'){
        if(text[i+1]==='"'){value+=c;i++;}
        else{quoted=false;closed=true;}
      }else{
        value+=c;
        if(c==='\n')line++;
      }
    }else if(c===','||c==='\n'){
      if(cells.length>=256)throw Error('Too many columns');
      cells.push(value);
      if(c==='\n'){
        if(cells.length>1||value||closed)rows.push({line:start,cells});
        if(rows.length>501)throw Error('Maximum 500 records');
        cells=[];
        start=++line;
      }
      value='';
      closed=false;
    }else if(closed||c==='"'&&value)throw Error('Unexpected quote on line '+line);
    else if(c==='"')quoted=true;
    else value+=c;
  }
  if(quoted||rows.length<2)throw Error('Expected headers and complete CSV records');
  const headers=rows.shift()!.cells.map(h=>h.trim());
  if(headers.includes('')||new Set(headers).size!==headers.length)throw Error('Missing or duplicate headers');
  return {headers,rows};
}

export function download(data:Blob,name:string){
  const anchor=document.createElement('a');
  anchor.href=URL.createObjectURL(data);
  anchor.download=name;
  anchor.click();
  setTimeout(()=>URL.revokeObjectURL(anchor.href),30000);
}

import { csv, parseCsv } from './interchange';

describe('Archive CSV',()=>{
  it('preserves quotes, embedded line breaks, Unicode and source lines',()=>{
    const rows=parseCsv(csv([['Title','Reference'],['Тест, "A"\nB',' =1'],['next','@cmd']])).rows;
    expect(rows[0].cells).toEqual(['Тест, "A"\nB',"' =1"]);
    expect(rows[1]).toEqual({line:4,cells:['next',"'@cmd"]});
  });
  it('rejects duplicate headers, malformed input and excess records',()=>{
    for(const text of ['A,A\nx,y','A\n"x','A\n'+'x\n'.repeat(501)])expect(()=>parseCsv(text)).toThrow();
    expect(parseCsv('A\n'+'x\n'.repeat(500)).rows.length).toBe(500);
  });
});

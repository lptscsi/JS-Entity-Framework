using System;
using System.Buffers.Binary;
using System.Text;

namespace RIAppDemo.BLL.DataServices.Archive;

internal static class ArchiveContent
{
    internal static string Validate(ReadOnlySpan<byte> bytes,string extension)
    {
        if(bytes.IsEmpty)throw new ArgumentException("Choose a non-empty document.");
        switch(extension)
        {
            case ".txt":
                var text=new UTF8Encoding(false,true).GetString(bytes);
                foreach(var c in text)
                    if(char.IsControl(c) && c is not ('\t' or '\r' or '\n'))
                        throw new ArgumentException("Expected UTF-8 text.");
                return "text/plain";
            case ".pdf" when bytes.StartsWith("%PDF-"u8) && bytes.IndexOf("/Type"u8)>=0 &&
                bytes.IndexOf("/Catalog"u8)>=0 && bytes.IndexOf("startxref"u8)>=0 &&
                bytes.TrimEnd((byte)'\n').TrimEnd((byte)'\r').EndsWith("%%EOF"u8):
                return "application/pdf";
            case ".png" when Png(bytes): return "image/png";
            case ".jpeg" or ".jpg" when Jpeg(bytes): return "image/jpeg";
            default: throw new ArgumentException("Expected PDF, PNG, JPEG or UTF-8 text with matching extension.");
        }
    }

    private static bool Png(ReadOnlySpan<byte> bytes)
    {
        if(!bytes.StartsWith(new byte[]{137,80,78,71,13,10,26,10}))return false;
        int offset=8;
        bool data=false;
        while(offset<=bytes.Length-12)
        {
            var n=BinaryPrimitives.ReadInt32BigEndian(bytes[offset..]);
            if(n<0 || n>bytes.Length-offset-12)return false;
            var kind=bytes.Slice(offset+4,4);
            if(offset==8 && (n!=13 || !kind.SequenceEqual("IHDR"u8) ||
                BinaryPrimitives.ReadInt32BigEndian(bytes[16..]) is <1 or >16384 ||
                BinaryPrimitives.ReadInt32BigEndian(bytes[20..]) is <1 or >16384))return false;
            uint crc=uint.MaxValue;
            foreach(var b in bytes.Slice(offset+4,n+4))
            {
                crc^=b;
                for(int bit=0;bit<8;bit++)crc=(crc>>1)^((crc&1)!=0?0xedb88320u:0);
            }
            if(~crc!=BinaryPrimitives.ReadUInt32BigEndian(bytes[(offset+n+8)..]))return false;
            offset+=12+n;
            if(kind.SequenceEqual("IDAT"u8) && n>0)data=true;
            if(kind.SequenceEqual("IEND"u8))return data && n==0 && offset==bytes.Length;
        }
        return false;
    }

    private static bool Jpeg(ReadOnlySpan<byte> bytes)
    {
        if(!bytes.StartsWith(new byte[]{255,216}) || !bytes.EndsWith(new byte[]{255,217}))return false;
        bool frame=false;
        int offset=2;
        while(offset<=bytes.Length-4)
        {
            if(bytes[offset++]!=255)return false;
            var marker=bytes[offset++];
            var length=BinaryPrimitives.ReadUInt16BigEndian(bytes[offset..]);
            if(length<2 || offset+length>bytes.Length-2)return false;
            if(marker is 192 or 193 or 194)frame=length>=8 &&
                BinaryPrimitives.ReadUInt16BigEndian(bytes[(offset+3)..]) is >0 and <=16384 &&
                BinaryPrimitives.ReadUInt16BigEndian(bytes[(offset+5)..]) is >0 and <=16384;
            if(marker==218)return frame && length>=6 && offset+length<bytes.Length-2;
            offset+=length;
        }
        return false;
    }
}

using System;
using System.Collections.Generic;

namespace RIAppDemo.Services;

public sealed class ArchiveActivity
{
    private readonly Queue<string> recent = new();
    private DateTime? last;
    private string source="Startup";

    public void Poll(string wake)
    {
        lock(recent)
        {
            last=DateTime.UtcNow;
            source=wake;
        }
    }

    public void Completed(int entity,string operation)
    {
        lock(recent)
        {
            recent.Enqueue($"{DateTime.UtcNow:HH:mm:ss} UTC · {operation} completed · entity {entity}");
            while(recent.Count>20)recent.Dequeue();
        }
    }

    public object Snapshot()
    {
        lock(recent)return new {last,source,recent=recent.ToArray()};
    }
}

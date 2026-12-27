namespace RIAPP.DataService.Core.Types
{
    /// <summary>Controls time-zone conversion across the service boundary.</summary>
    public enum DateConversion
    {
        /// <summary>Preserve the supplied date and time without zone conversion.</summary>
        None = 0,
        
        /// <summary>Convert server-local time to client-local time.</summary>
        ServerLocalToClientLocal = 1,

        /// <summary>Convert UTC to client-local time.</summary>
        UtcToClientLocal = 2
    }

}

using RIAPP.DataService.Core.Types;

namespace RIAPP.DataService.Annotations.Metadata
{
    /// <summary>Specifies how date and time values cross the service boundary.</summary>
    public interface IDateConversionData
    {
        /// <summary>Selects the conversion applied to date and time values.</summary>
        DateConversion DateConversion { get; set; }
    }
}
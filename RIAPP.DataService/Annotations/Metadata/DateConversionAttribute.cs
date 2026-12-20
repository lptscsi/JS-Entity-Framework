using RIAPP.DataService.Core.Types;
using System;

namespace RIAPP.DataService.Annotations.Metadata
{
    /// <summary>Selects how the annotated date is converted across time zones.</summary>
    [AttributeUsage(AttributeTargets.Parameter)]
    public class DateConversionAttribute : Attribute, IDateConversionData
    {
        /// <summary>Initializes a date conversion policy.</summary>
        public DateConversionAttribute()
        {
            DateConversion = DateConversion.None;
        }

        /// <inheritdoc/>
        public DateConversion DateConversion { get; set; }
    }
}
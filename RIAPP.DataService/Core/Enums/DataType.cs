namespace RIAPP.DataService.Core.Types
{
    /// <summary>Identifies the scalar representation used in service metadata.</summary>
    public enum DataType
    {
        /// <summary>No scalar mapping is specified.</summary>
        None = 0,
        
        /// <summary>Text value.</summary>
        String = 1,
        
        /// <summary>Boolean value.</summary>
        Bool = 2,
        
        /// <summary>Whole number.</summary>
        Integer = 3,
        
        /// <summary>Decimal number with decimal precision.</summary>
        Decimal = 4,

        /// <summary>Floating-point number.</summary>
        Float = 5,

        /// <summary>Calendar date with time of day.</summary>
        DateTime = 6,

        /// <summary>Calendar date without a time component.</summary>
        Date = 7,
        
        /// <summary>Time value without a calendar date.</summary>
        Time = 8,

        /// <summary>Globally unique identifier.</summary>
        Guid = 9,

        /// <summary>Binary data represented as bytes.</summary>
        Binary = 10
    }
}

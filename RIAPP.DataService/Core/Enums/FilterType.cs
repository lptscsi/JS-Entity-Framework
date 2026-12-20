namespace RIAPP.DataService.Core.Types
{
    /// <summary>Specifies how a query compares a field with supplied values.</summary>
    public enum FilterType
    {
        /// <summary>Match a single value or any member of a supplied list.</summary>
        Equals = 0,

        /// <summary>Match values between two inclusive bounds.</summary>
        Between = 1,

        /// <summary>Match text with the supplied prefix.</summary>
        StartsWith = 2,

        /// <summary>Match text with the supplied suffix.</summary>
        EndsWith = 3,

        /// <summary>Match text containing the supplied substring.</summary>
        Contains = 4,

        /// <summary>Require a value greater than the operand.</summary>
        Gt = 5,

        /// <summary>Require a value less than the operand.</summary>
        Lt = 6,

        /// <summary>Require a value at least as large as the operand.</summary>
        GtEq = 7,

        /// <summary>Require a value no greater than the operand.</summary>
        LtEq = 8,

        /// <summary>Exclude the specified value.</summary>
        NotEq = 9
    }
}

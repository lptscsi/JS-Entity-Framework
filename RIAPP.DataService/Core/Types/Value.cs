#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Pairs a serialized field value with its position.</summary>
    public class Value
    {
        /// <summary>Initializes the value to null and the position to -1.</summary>
        public Value()
        {
            val = null;
            ord = -1;
        }


        /// <summary>Contains the serialized field value.</summary>
        public string? val { get; set; }

        /// <summary>Gives the field position, or -1 before assignment.</summary>
        public int ord { get; set; }
    }
}
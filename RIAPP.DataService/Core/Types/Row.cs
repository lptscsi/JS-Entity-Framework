namespace RIAPP.DataService.Core.Types
{
    /// <summary>Represents a serialized entity as positional values and a key.</summary>
    public class Row
    {
        /// <summary>Creates an empty row for deserialization.</summary>
        public Row()
        {
            v = [];
            k = string.Empty;
        }

        /// <summary>Pairs the projected values with the serialized row key.</summary>
        /// <param name="v">Values in result column order.</param>
        /// <param name="k">Serialized primary key.</param>
        public Row(object[] v, string k)
        {
            this.v = v;
            this.k = k;
        }

        /// <summary>Contains values in the order of the response columns.</summary>
        public object[] v { get; set; }

        /// <summary>Joins key components in primary-key order with semicolons.</summary>
        public string k { get; set; }
    }
}
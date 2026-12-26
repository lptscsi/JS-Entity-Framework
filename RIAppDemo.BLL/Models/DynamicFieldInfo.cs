using System;

namespace RIAppDemo.BLL.Models
{
    /// <summary>
    /// Schema definition of a user-defined field of the dynamic demo entity.
    /// Used both by the schema invoke methods and by the persisted demo store.
    /// </summary>
    public class DynamicFieldInfo
    {
        public string Name { get; set; } = "";

        /// <summary>One of: String, Integer, Decimal, Bool, Date, DateTime.</summary>
        public string DataType { get; set; } = "String";

        public bool IsNullable { get; set; } = true;

        /// <summary>Maximum length for String fields; values &lt;= 0 mean unlimited.</summary>
        public int MaxLength { get; set; } = -1;

        /// <summary>Optional "min,max" range for numeric or "yyyy-MM-dd" bounds for date fields.</summary>
        public string Range { get; set; } = "";

        /// <summary>Optional regular expression for String fields.</summary>
        public string Regex { get; set; } = "";
    }
}

using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Resources;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Xml.Linq;

namespace RIAPP.DataService.Utils
{
    /// <summary>Builds XML descriptions of entity mutations for change tracking.</summary>
    public static class DiffGram
    {
        /// <summary>Follows a dotted property path on an entity.</summary>
        /// <param name="obj">Object to serialize.</param>
        /// <param name="propertyName">Name of the property to access.</param>
        /// <returns>The value at the end of the path.</returns>
        private static object GetValue(object obj, string propertyName)
        {
            string[] parts = propertyName.Split('.');
            System.Type objType = obj.GetType();
            System.Reflection.PropertyInfo pinfo = objType.GetProperty(parts[0]);
            if (pinfo == null)
            {
                throw new Exception(string.Format(ErrorStrings.ERR_PROPERTY_IS_MISSING, objType.Name, propertyName));
            }

            if (parts.Length == 1)
            {
                return pinfo.GetValue(obj, null);
            }
            object pval = pinfo.GetValue(obj, null);
            if (pval == null)
            {
                throw new Exception(string.Format(ErrorStrings.ERR_PPROPERTY_ISNULL, objType.Name, pinfo.Name));
            }

            return GetValue(pval, string.Join(".", parts.Skip(1)));
        }

        /// <summary>Extracts the named properties for comparison.</summary>
        /// <param name="t">CLR type to expose to the client.</param>
        /// <param name="obj">Object to serialize.</param>
        /// <param name="propNames">Names of the properties to compare.</param>
        /// <returns>Property values indexed by path.</returns>
        private static IDictionary<string, object> GetValues(Type t, object obj, string[] propNames)
        {
            Expando res = [];

            if (obj == null)
            {
                return res;
            }

            foreach (string name in propNames)
            {
                res.Add(name, PropHelper.GetValue(obj, name, false));
            }
            return res;
        }

        /// <summary>Compares two field maps and records key information.</summary>
        /// <param name="d1">First set of field values.</param>
        /// <param name="d2">Second set of field values.</param>
        /// <param name="t">CLR type whose property values are compared.</param>
        /// <param name="pkNames">Names of the key properties.</param>
        /// <param name="dpk">Key values identifying the row.</param>
        /// <param name="changeType">Kind of mutation applied to the entity.</param>
        /// <param name="dbSetName">Metadata name of the entity set.</param>
        /// <returns>An XML change record.</returns>
        public static string GetDiffGram(
            IDictionary<string, object> d1,
            IDictionary<string, object> d2,
            Type t,
            string[] pkNames,
            IDictionary<string, object> dpk,
            ChangeType changeType,
            string dbSetName)
        {
            LinkedList<Vals> lst = new();

            foreach (string pnm in d1.Keys.Intersect(d2.Keys))
            {
                object val1 = d1[pnm];
                object val2 = d2[pnm];

                if (val2 != null && val1 != null)
                {
                    if (!val2.ToString().Equals(val1.ToString(), StringComparison.Ordinal))
                    {
                        lst.AddLast(new Vals
                        {
                            Val1 = val1,
                            Val2 = val2,
                            Name = pnm
                        });
                    }
                }
                else if (val1 == null && val2 != null)
                {
                    lst.AddLast(new Vals
                    {
                        Val1 = val1,
                        Val2 = val2,
                        Name = pnm
                    });
                }
                else if (val1 != null && val2 == null)
                {
                    lst.AddLast(new Vals
                    {
                        Val1 = val1,
                        Val2 = val2,
                        Name = pnm
                    });
                }
            }

            foreach (string pnm in d1.Keys.Except(d2.Keys))
            {
                object val1 = d1[pnm];
                if (val1 != null)
                {
                    lst.AddLast(new Vals
                    {
                        Val1 = val1,
                        Val2 = "",
                        Name = pnm
                    });
                }
                /*
                else if (val1 == null)
                {
                    lst.AddLast(new Vals {Val1 = "NULL", Val2 = "", Name = pnm});
                }
                */
            }

            foreach (string pnm in d2.Keys.Except(d1.Keys))
            {
                object val2 = d2[pnm];
                if (val2 != null)
                {
                    lst.AddLast(new Vals
                    {
                        Val1 = "",
                        Val2 = val2,
                        Name = pnm
                    });
                }
                /*
                else if (val2 == null)
                {
                    lst.AddLast(new Vals {Val1 = "", Val2 = "NULL", Name = pnm});
                }
                */
            }

            string pkval = string.Join(",", pkNames.Select(nm => dpk[nm].ToString()));

            XElement x = new("diffgram",
                new XAttribute("dbset-name", dbSetName),
                new XAttribute("key-name", string.Join(",", pkNames)),
                new XAttribute("key-val", pkval),
                new XAttribute("change-type", changeType),
                from v in lst
                select new XElement(v.Name,
                    new XAttribute("old", v.Val1),
                    new XAttribute("new", v.Val2)
                ));
            return x.ToString();
        }

        /// <summary>Reads selected properties from two entities and compares them.</summary>
        /// <param name="obj1">First object to compare.</param>
        /// <param name="obj2">Second object to compare.</param>
        /// <param name="t">CLR type whose property values are compared.</param>
        /// <param name="propNames">Names of the properties to compare.</param>
        /// <param name="pkNames">Names of the key properties.</param>
        /// <param name="changeType">Kind of mutation applied to the entity.</param>
        /// <param name="dbSetName">Metadata name of the entity set.</param>
        /// <returns>An XML change record for the specified operation.</returns>
        public static string GetDiffGram(object obj1, object obj2, Type t, string[] propNames, string[] pkNames, ChangeType changeType, string dbSetName)
        {
            IDictionary<string, object> d1 = GetValues(t, obj1, propNames);
            IDictionary<string, object> d2 = GetValues(t, obj2, propNames);
            object obj = obj2 ?? obj1;
            IDictionary<string, object> dpk = GetValues(t, obj, pkNames);

            return GetDiffGram(d1, d2, t, pkNames, dpk, changeType, dbSetName);
        }

        private struct Vals
        {
            /// <summary>Identifies the field whose values are compared.</summary>
            public string Name { get; set; }

            /// <summary>Stores the first value in a tracked comparison.</summary>
            public object Val1 { get; set; }

            /// <summary>Stores the second value in a tracked comparison.</summary>
            public object Val2 { get; set; }
        }
    }
}
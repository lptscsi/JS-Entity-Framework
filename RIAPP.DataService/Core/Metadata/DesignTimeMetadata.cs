using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils.Extensions;
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;
using System.Reflection;
using System.Xml.Linq;

namespace RIAPP.DataService.Core.Metadata
{
    /// <summary>Holds editable service metadata before runtime validation.</summary>
    public class DesignTimeMetadata
    {
        // private static readonly XNamespace NS_XAML_PRESENTATION = "http://schemas.microsoft.com/winfx/2006/xaml/presentation";
        private static readonly XNamespace NS_DATA = $"clr-namespace:{typeof(DbSetInfo).Namespace};assembly={typeof(DbSetInfo).Assembly.GetName().Name}";
        private static readonly XNamespace NS_XAML = "http://schemas.microsoft.com/winfx/2006/xaml";

        /// <summary>Lists the entity sets in the schema.</summary>
        [DesignerSerializationVisibility(DesignerSerializationVisibility.Content)]
        public DbSetInfoList DbSets { get; } = [];

        /// <summary>Describes the relationships between sets.</summary>
        [DesignerSerializationVisibility(DesignerSerializationVisibility.Content)]
        public AssocList Associations { get; } = [];

        /// <summary>Lists additional TypeScript imports for generated clients.</summary>
        public List<string> TypeScriptImports = [];


        /// <summary>Writes the schema as XML.</summary>
        /// <returns>The serialized metadata document.</returns>
        public string ToXML()
        {
            Type dbSetType = DbSets.Any() ? DbSets.First().GetEntityType() : GetType();

            XNamespace ns_dal = $"clr-namespace:{dbSetType.Namespace};assembly={dbSetType.Assembly.GetName().Name}";

            XElement xElement = new(NS_DATA + "Metadata",
                new XAttribute(XNamespace.Xmlns + "x", NS_XAML.ToString()),
                new XAttribute(XNamespace.Xmlns + "data", NS_DATA.ToString()),
                new XAttribute(XNamespace.Xmlns + "dal", ns_dal.ToString()),
                new XAttribute(NS_XAML + "Key", "ResourceKey"),
                new XElement(NS_DATA + "Metadata.DbSets",
                    from dbset in DbSets
                    select new XElement(NS_DATA + "DbSetInfo",
                        new XAttribute("dbSetName", dbset.dbSetName),
                        new[] { new XAttribute("isTrackChanges", dbset.GetIsTrackChanges()) },
                        new XAttribute("enablePaging", dbset.enablePaging),
                        dbset.enablePaging ? new[] { new XAttribute("pageSize", dbset.pageSize) } : new XAttribute[0],
                        new XAttribute("EntityType", $"{{x:Type dal:{dbset.GetEntityType().Name}}}"),
                        new XElement(NS_DATA + "DbSetInfo.fieldInfos", _FieldsToXElements(dbset.fieldInfos)
                            ))),
                new XElement(NS_DATA + "Metadata.Associations",
                    from assoc in Associations
                    select new XElement(NS_DATA + "Association",
                        new XAttribute("name", assoc.name),
                        string.IsNullOrWhiteSpace(assoc.parentDbSetName)
                            ? new XAttribute[0]
                            : new[] { new XAttribute("parentDbSetName", assoc.parentDbSetName) },
                        string.IsNullOrWhiteSpace(assoc.childDbSetName)
                            ? new XAttribute[0]
                            : new[] { new XAttribute("childDbSetName", assoc.childDbSetName) },
                        string.IsNullOrWhiteSpace(assoc.childToParentName)
                            ? new XAttribute[0]
                            : new[] { new XAttribute("childToParentName", assoc.childToParentName) },
                        string.IsNullOrWhiteSpace(assoc.parentToChildrenName)
                            ? new XAttribute[0]
                            : new[] { new XAttribute("parentToChildrenName", assoc.parentToChildrenName) },
                        assoc.onDeleteAction == DeleteAction.NoAction
                            ? new XAttribute[0]
                            : new[] { new XAttribute("onDeleteAction", assoc.onDeleteAction) },
                        new XElement(NS_DATA + "Association.fieldRels",
                            from fldRel in assoc.fieldRels
                            select new XElement(NS_DATA + "FieldRel",
                                new XAttribute("parentField", fldRel.parentField),
                                new XAttribute("childField", fldRel.childField)
                                )
                            )
                        ))
                );

            string xml = xElement.ToString();
            return xml;
        }

        /// <summary>Reads a service schema from XML.</summary>
        /// <param name="xml">Serialized schema to parse.</param>
        /// <returns>The populated design-time model.</returns>
        public static DesignTimeMetadata FromXML(string xml)
        {
            DesignTimeMetadata metadata = new();
            XDocument xdoc = XDocument.Parse(xml);
            XElement xmetadata = xdoc.Element(NS_DATA + "Metadata");
            XElement xdbSets = xmetadata.Element(NS_DATA + "Metadata.DbSets");
            IEnumerable<XProcessingInstruction> ximports = xmetadata.Nodes().Where(n => n is XProcessingInstruction && (n as XProcessingInstruction).Target == "import").Cast<XProcessingInstruction>();

            foreach (XProcessingInstruction xpc in ximports)
            {
                metadata.TypeScriptImports.Add(xpc.Data);
            }

            if (xdbSets != null)
            {
                foreach (XElement xdbSet in xdbSets.Elements(NS_DATA + "DbSetInfo"))
                {
                    string dbSetName = (string)xdbSet.Attribute("dbSetName");

                    string xType1 = xdbSet.Attribute("EntityType")?.Value;
                    if (string.IsNullOrEmpty(xType1))
                    {
                        throw new InvalidOperationException($"EntityType for DbSet: {dbSetName} is empty");
                    }
                    Type entityType = _GetTypeFromXType(xType1, xdoc);

                    string xType2 = xdbSet.Attribute("HandlerType")?.Value;
                    Type handlerType = _GetTypeFromXType(xType2, xdoc);

                    string xType3 = xdbSet.Attribute("ValidatorType")?.Value;
                    Type validatorType = _GetTypeFromXType(xType3, xdoc);

                    DbSetInfo dbSetInfo = new(dbSetName);

                    FieldsList fieldsList = [];

                    dbSetInfo.SetEntityType(entityType);
                    if (handlerType != null)
                    {
                        dbSetInfo.SetHandlerType(handlerType);
                    }
                    if (validatorType != null)
                    {
                        dbSetInfo.SetValidatorType(validatorType);
                    }

                    if (xdbSet.Attributes("enablePaging").Any())
                    {
                        dbSetInfo.enablePaging = (bool)xdbSet.Attribute("enablePaging");
                    }

                    if (xdbSet.Attributes("pageSize").Any())
                    {
                        dbSetInfo.pageSize = (int)xdbSet.Attribute("pageSize");
                    }

                    if (xdbSet.Attributes("isTrackChanges").Any())
                    {
                        dbSetInfo.SetIsTrackChanges((bool)xdbSet.Attribute("isTrackChanges"));
                    }

                    XElement xFields = xdbSet.Element(NS_DATA + "DbSetInfo.fieldInfos");
                    IEnumerable<XElement> fields = xFields.Elements(NS_DATA + "Field");
                    fieldsList.AddRange(_XElementsToFieldList(fields));

                    metadata.DbSets.Add(new DbSetInfo(dbSetInfo, fieldsList));
                }
            }

            XElement xAssocs = xmetadata.Element(NS_DATA + "Metadata.Associations");
            if (xAssocs != null)
            {
                foreach (XElement xAssoc in xAssocs.Elements(NS_DATA + "Association"))
                {
                    Association assoc = new()
                    {
                        name = (string)xAssoc.Attribute("name")
                    };
                    if (xAssoc.Attributes("parentDbSetName").Any())
                    {
                        assoc.parentDbSetName = (string)xAssoc.Attribute("parentDbSetName");
                    }

                    if (xAssoc.Attributes("childDbSetName").Any())
                    {
                        assoc.childDbSetName = (string)xAssoc.Attribute("childDbSetName");
                    }

                    if (xAssoc.Attributes("childToParentName").Any())
                    {
                        assoc.childToParentName = (string)xAssoc.Attribute("childToParentName");
                    }

                    if (xAssoc.Attributes("parentToChildrenName").Any())
                    {
                        assoc.parentToChildrenName = (string)xAssoc.Attribute("parentToChildrenName");
                    }

                    if (xAssoc.Attributes("onDeleteAction").Any())
                    {
                        assoc.onDeleteAction =
                            (DeleteAction)Enum.Parse(typeof(DeleteAction), xAssoc.Attribute("onDeleteAction").Value);
                    }

                    XElement xFieldRels = xAssoc.Element(NS_DATA + "Association.fieldRels");
                    if (xFieldRels != null)
                    {
                        foreach (XElement xFieldRel in xFieldRels.Elements(NS_DATA + "FieldRel"))
                        {
                            FieldRel fldRel = new()
                            {
                                parentField = (string)xFieldRel.Attribute("parentField"),
                                childField = (string)xFieldRel.Attribute("childField")
                            };
                            assoc.fieldRels.Add(fldRel);
                        }
                    }

                    metadata.Associations.Add(assoc);
                }
            }

            return metadata;
        }

        /// <summary>Generates XML field definitions from CLR types.</summary>
        /// <param name="classTypes">CLR types to describe.</param>
        /// <returns>The combined XML definitions.</returns>
        public static string ClassTypesToXML(IEnumerable<Type> classTypes)
        {
            classTypes = classTypes.Where(t => t.IsClass && !t.IsArray);
            Dictionary<Type, string> dic_types = [];

            foreach (Type classType in classTypes)
            {
                string ns_dal = $"clr-namespace:{classType.Namespace};assembly={classType.Assembly.GetName().Name}";
                dic_types.Add(classType, ns_dal);
            }

            Dictionary<string, string> dic_ns_prefix = [];
            LinkedList<XAttribute> dal_ns_attributes = new();
            int i = 0;

            foreach (string ns in dic_types.Values)
            {
                if (!dic_ns_prefix.ContainsKey(ns))
                {
                    ++i;
                    string prefix = $"dal{i}";
                    dic_ns_prefix.Add(ns, prefix);
                    dal_ns_attributes.AddLast(new XAttribute(XNamespace.Xmlns + prefix, ns));
                }
            }

            XElement xElement = new(NS_DATA + "Metadata",
                new XAttribute(XNamespace.Xmlns + "x", NS_XAML.ToString()),
                new XAttribute(XNamespace.Xmlns + "data", NS_DATA.ToString()),
                dal_ns_attributes.ToArray(),
                new XAttribute(NS_XAML + "Key", "ResourceKey"),
                new XElement(NS_DATA + "Metadata.DbSets",
                    from classType in classTypes
                    select new XElement(NS_DATA + "DbSetInfo",
                        new XAttribute("dbSetName", classType.Name),
                        new XAttribute("enablePaging", true),
                        new XAttribute("pageSize", 25),
                        new XAttribute("EntityType", $"{{x:Type {dic_ns_prefix[dic_types[classType]]}:{classType.Name}}}"),
                        new XElement(NS_DATA + "DbSetInfo.fieldInfos", _PropsToXElements(classType.GetProperties(), 0)
                            )))
                );

            return xElement.ToString();
        }

        /// <summary>Generates XML for a single CLR model.</summary>
        /// <param name="classType">CLR type to describe.</param>
        /// <returns>The XML representation of the model.</returns>
        public static string ClassTypeToXML(Type classType)
        {
            return ClassTypesToXML(new[] { classType });
        }

        #region Helper methods

        private const int MAX_DEPTH = 2;

        /// <summary>Expands property metadata recursively up to the configured depth limit.</summary>
        /// <param name="props">Properties to include.</param>
        /// <param name="level">Current nesting depth.</param>
        /// <returns>Property elements, or an empty sequence beyond the depth limit.</returns>
        private static IEnumerable<XElement> _PropsToXElements(PropertyInfo[] props, int level)
        {
            if (level > MAX_DEPTH)
            {
                return Enumerable.Empty<XElement>();
            }

            DataType toDataType(Type propType)
            {
                DataType res;
                try
                {
                    res = propType.IsArrayType() ? DataType.None : propType.GetDataType();
                }
                catch (UnsupportedTypeException)
                {
                    res = DataType.None;
                }

                return res;
            }
            ;

            bool isComplexType(Type propType)
            {
                return propType.IsClass && propType != typeof(string) && !propType.IsArray &&
                       propType.GetProperties().Any();
            }
            ;

            return from prop in props
                   select new XElement(NS_DATA + "Field",
                       new XAttribute("fieldName", prop.Name),
                       new XAttribute("dataType", toDataType(prop.PropertyType)),
                       prop.PropertyType.IsNullableType() || prop.PropertyType == typeof(string)
                           ? new[] { new XAttribute("isNullable", true) }
                           : new XAttribute[0],
                       prop.SetMethod == null ? new[] { new XAttribute("isReadOnly", true) } : new XAttribute[0],
                       isComplexType(prop.PropertyType)
                           ? new[] { new XAttribute("fieldType", FieldType.Object) }
                           : new XAttribute[0],
                       isComplexType(prop.PropertyType) && level < MAX_DEPTH
                           ? new[]
                           {
                            new XElement(NS_DATA + "Field.nested",
                                _PropsToXElements(prop.PropertyType.GetProperties(), level + 1))
                           }
                           : new XElement[0]
                       );
        }

        /// <summary>Serializes field definitions and their nested fields.</summary>
        /// <param name="fields">Field definitions to process.</param>
        /// <returns>XML elements representing the supplied field list.</returns>
        private static IEnumerable<XElement> _FieldsToXElements(IFieldsList fields)
        {
            return from fld in fields
                   select new XElement(NS_DATA + "Field",
                       new XAttribute("fieldName", fld.fieldName),
                       fld.dataType != DataType.None ? new XAttribute("dataType", fld.dataType) : null,
                       fld.isPrimaryKey > 0 ? new[] { new XAttribute("isPrimaryKey", fld.isPrimaryKey) } : new XAttribute[0],
                       fld.dataType == DataType.String && fld.maxLength > -1
                           ? new[] { new XAttribute("maxLength", fld.maxLength) }
                           : new XAttribute[0],
                       !fld.isNullable ? new[] { new XAttribute("isNullable", fld.isNullable) } : new XAttribute[0],
                       fld.isAutoGenerated
                           ? new[] { new XAttribute("isAutoGenerated", fld.isAutoGenerated) }
                           : new XAttribute[0],
                       fld.allowClientDefault
                           ? new[] { new XAttribute("allowClientDefault", fld.allowClientDefault) }
                           : new XAttribute[0],
                       !fld.isNeedOriginal
                           ? new[] { new XAttribute("isNeedOriginal", fld.isNeedOriginal) }
                           : new XAttribute[0],
                       fld.isReadOnly ? new[] { new XAttribute("isReadOnly", fld.isReadOnly) } : new XAttribute[0],
                       fld.fieldType != FieldType.None
                           ? new[] { new XAttribute("fieldType", fld.fieldType) }
                           : new XAttribute[0],
                       fld.dateConversion != DateConversion.None
                           ? new[] { new XAttribute("dateConversion", fld.dateConversion) }
                           : new XAttribute[0],
                       !string.IsNullOrWhiteSpace(fld.range)
                           ? new[] { new XAttribute("range", fld.range) }
                           : new XAttribute[0],
                       !string.IsNullOrWhiteSpace(fld.regex)
                           ? new[] { new XAttribute("regex", fld.regex) }
                           : new XAttribute[0],
                       !string.IsNullOrWhiteSpace(fld.dependentOn)
                           ? new[] { new XAttribute("dependentOn", fld.dependentOn) }
                           : new XAttribute[0],
                       !string.IsNullOrWhiteSpace(fld.GetDataTypeName())
                           ? new[] { new XAttribute("dataTypeName", fld.GetDataTypeName()) }
                           : new XAttribute[0],
                       !fld.IsHasNestedFields()
                           ? new XElement[0]
                           : new[] { new XElement(NS_DATA + "Field.nested", _FieldsToXElements(fld.nested)) }
                       );
        }

        /// <summary>Reconstructs field metadata from serialized elements.</summary>
        /// <param name="xFields">XML elements representing fields.</param>
        /// <returns>A field list including nested definitions.</returns>
        private static FieldsList _XElementsToFieldList(IEnumerable<XElement> xFields)
        {
            FieldsList fields = [];

            foreach (XElement xField in xFields)
            {
                Field field = new()
                {
                    fieldName = (string)xField.Attribute("fieldName")
                };
                if (xField.Attributes("isPrimaryKey").Any())
                {
                    field.isPrimaryKey = (short)xField.Attribute("isPrimaryKey");
                }

                if (xField.Attributes("dataType").Any())
                {
                    field.dataType = (DataType)Enum.Parse(typeof(DataType), xField.Attribute("dataType").Value);
                }

                if (xField.Attributes("maxLength").Any())
                {
                    field.maxLength = (short)xField.Attribute("maxLength");
                }

                if (xField.Attributes("isNullable").Any())
                {
                    field.isNullable = (bool)xField.Attribute("isNullable");
                }

                if (xField.Attributes("isReadOnly").Any())
                {
                    field.isReadOnly = (bool)xField.Attribute("isReadOnly");
                }

                if (xField.Attributes("isAutoGenerated").Any())
                {
                    field.isAutoGenerated = (bool)xField.Attribute("isAutoGenerated");
                }

                if (xField.Attributes("allowClientDefault").Any())
                {
                    field.allowClientDefault = (bool)xField.Attribute("allowClientDefault");
                }

                if (xField.Attributes("isNeedOriginal").Any())
                {
                    field.isNeedOriginal = (bool)xField.Attribute("isNeedOriginal");
                }

                if (xField.Attributes("dateConversion").Any())
                {
                    field.dateConversion =
                        (DateConversion)Enum.Parse(typeof(DateConversion), xField.Attribute("dateConversion").Value);
                }

                if (xField.Attributes("fieldType").Any())
                {
                    field.fieldType = (FieldType)Enum.Parse(typeof(FieldType), xField.Attribute("fieldType").Value);
                }

                if (xField.Attributes("range").Any())
                {
                    field.range = (string)xField.Attribute("range");
                }

                if (xField.Attributes("regex").Any())
                {
                    field.regex = (string)xField.Attribute("regex");
                }

                if (xField.Attributes("dependentOn").Any())
                {
                    field.dependentOn = (string)xField.Attribute("dependentOn");
                }

                if (xField.Attributes("dataTypeName").Any())
                {
                    field.SetDataTypeName((string)xField.Attribute("dataTypeName"));
                }

                if (xField.Elements(NS_DATA + "Field.nested").Any())
                {
                    field.nested.AddRange(_XElementsToFieldList(xField.Element(NS_DATA + "Field.nested").Elements(NS_DATA + "Field")));
                }

                fields.Add(field);
            }

            return fields;
        }

        /// <summary>Resolves a XAML type against the document namespace mappings.</summary>
        /// <param name="xType">XAML type reference.</param>
        /// <param name="xdoc">Document supplying namespace declarations.</param>
        /// <returns>The corresponding CLR type.</returns>
        private static Type _GetTypeFromXType(string xType, XDocument xdoc)
        {
            if (string.IsNullOrEmpty(xType)) { return null; }

            if (!(xType.StartsWith("{") && xType.EndsWith("}")))
            {
                throw new Exception(string.Format("Invalid EntityType attribute value: {0}", xType));
            }

            string[] typeParts = xType.TrimStart('{').TrimEnd('}').Split(' ');
            if (typeParts.Length != 2)
            {
                throw new Exception(string.Format("Invalid entity type: {0}", xType));
            }

            string[] typeParts1 = [.. typeParts[0].Split(':').Select(s => s.Trim())];
            string[] typeParts2 = [.. typeParts[1].Split(':').Select(s => s.Trim())];

            XNamespace xaml_ns = xdoc.Root.GetNamespaceOfPrefix(typeParts1[0]);
            if (xaml_ns != NS_XAML)
            {
                throw new Exception(string.Format("Can not get xaml namespace for xType: {0}", typeParts1[0]));
            }

            if (typeParts1[1] != "Type")
            {
                throw new Exception(string.Format("Invalid EntityType attribute value: {0}", xType));
            }

            XNamespace xEntity_ns = xdoc.Root.GetNamespaceOfPrefix(typeParts2[0]);
            if (xEntity_ns == null)
            {
                throw new Exception(string.Format("Can not get clr namespace for the prefix: {0}", typeParts2[0]));
            }
            if (xEntity_ns.ToString().IndexOf("clr-namespace:") < 0)
            {
                throw new Exception(string.Format("The namespace: {0} is not valid clr namespace", xEntity_ns));
            }

            string entity_ns = RemoveWhitespace(xEntity_ns.ToString()).Replace("clr-namespace:", "");
            string entityTypeName = typeParts2[1];
            string[] nsparts = entity_ns.Split(';');

            entityTypeName = $"{nsparts[0]}.{entityTypeName}";
            if (nsparts.Length == 2 && nsparts[1].IndexOf("assembly=") >= 0)
            {
                entityTypeName = $"{entityTypeName}, {nsparts[1].Replace("assembly=", "")}";
            }
            Type entityType = Type.GetType(entityTypeName, true);
            return entityType;
        }

        private static string RemoveWhitespace(string input)
        {
            return new string([.. input.ToCharArray().Where(c => !char.IsWhiteSpace(c))]);
        }

        #endregion
    }
}
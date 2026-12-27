using RIAPP.DataService.Annotations.CodeGen;
using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using RIAPP.DataService.Utils.Extensions;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Text;

namespace RIAPP.DataService.Core.CodeGen
{
    /// <summary>Builds the TypeScript service client from resolved metadata.</summary>
    public class TypeScriptHelper
    {
        private readonly List<Type> _clientTypes;
        private readonly string _jriappImportPath;
        private readonly RunTimeMetadata _metadata;
        private readonly StringBuilder _sb = new(4096);
        private readonly List<DbSetInfo> _dbSets;
        private readonly List<Association> _associations;
        private readonly ISerializer _serializer;
        private readonly IValueConverter _valueConverter;
        private readonly IDataHelper _dataHelper;

        private readonly CodeGenTemplate _entityTemplate = new("Entity.txt");
        private readonly CodeGenTemplate _entityIntfTemplate = new("EntityInterface.txt");
        private readonly CodeGenTemplate _dictionaryTemplate = new("Dictionary.txt");
        private readonly CodeGenTemplate _listTemplate = new("List.txt");
        private readonly CodeGenTemplate _listItemTemplate = new("ListItem.txt");
        private readonly CodeGenTemplate _dbSetTemplate = new("DbSet.txt");

        /// <summary>Generate complex properties for the Proxy-capable jRIApp runtime.</summary>
        public bool UseComplexPropertyProxies { get; init; }

        /// <summary>Initializes the client generator and its conversion dependencies.</summary>
        /// <param name="serializer">Serializer used for client payloads.</param>
        /// <param name="dataHelper">Field and argument conversion service.</param>
        /// <param name="valueConverter">Converter used to map scalar types.</param>
        /// <param name="metadata">Resolved schema for the operation.</param>
        /// <param name="jriappImportPath">Module specifier for the jRIApp client runtime.</param>
        /// <param name="clientTypes">Additional CLR types to expose in client code.</param>
        public TypeScriptHelper(
            ISerializer serializer,
            IDataHelper dataHelper,
            IValueConverter valueConverter,
            RunTimeMetadata metadata,
            string jriappImportPath,
            IEnumerable<Type> clientTypes)
        {
            _serializer = serializer ?? throw new ArgumentNullException(nameof(serializer));
            _dataHelper = dataHelper ?? throw new ArgumentNullException(nameof(dataHelper));
            _valueConverter = valueConverter ?? throw new ArgumentNullException(nameof(valueConverter));
            _metadata = metadata ?? throw new ArgumentNullException(nameof(metadata));
            _jriappImportPath = jriappImportPath;
            _clientTypes = [.. clientTypes ?? []];
            _dbSets = [.. _metadata.DbSets.Values.OrderBy(v => v.dbSetName)];
            _associations = [.. _metadata.Associations.Values.OrderBy(a => a.name)];
        }

        /// <summary>Tracks additional CLR types discovered during generation.</summary>
        /// <param name="type">CLR type to inspect.</param>
        private void _OnNewClientTypeAdded(Type type)
        {
            if (!_clientTypes.Contains(type))
            {
                _clientTypes.Add(type);
            }
        }

        private void WriteStringLine(string str)
        {
            _sb.AppendLine(str);
        }

        private void WriteLine()
        {
            _sb.AppendLine();
        }

        private static void AddComment(StringBuilder sb, string comment)
        {
            sb.AppendLine(@"/*");
            sb.AppendLine(comment);
            sb.AppendLine("*/");
            sb.AppendLine();
        }

        private static string TrimEnd(string s)
        {
            if (!string.IsNullOrEmpty(s))
            {
                return s.TrimEnd('\r', '\n', '\t', ' ');
            }

            return string.Empty;
        }

        /// <summary>Renders the context, entities and their related client declarations.</summary>
        /// <param name="comment">Optional comment to include in generated source.</param>
        /// <returns>The generated TypeScript source.</returns>
        public string CreateTypeScript(string comment = null)
        {
            using (DotNet2TS dotNet2TS = new(_valueConverter, (t) => _OnNewClientTypeAdded(t)))
            {
                _sb.Length = 0;
                if (!string.IsNullOrWhiteSpace(comment))
                {
                    AddComment(_sb, comment);
                }
                WriteStringLine(CreateHeader());
                WriteLine();

                ProcessMethodArgs(dotNet2TS);

                string isvcMethods = CreateISvcMethods(dotNet2TS);

                //create typed Lists and Dictionaries
                string listTypes = CreateClientTypes(dotNet2TS);
                //get interface declarations for all client types
                string sbInterfaceDefs = dotNet2TS.GetInterfaceDeclarations();

                if (!string.IsNullOrWhiteSpace(sbInterfaceDefs))
                {
                    WriteStringLine(@"// #region INTERFACE REGION");
                    WriteLine();

                    WriteStringLine(sbInterfaceDefs);
                    WriteLine();

                    WriteStringLine(@"// #endregion INTERFACE REGION");
                    WriteLine();
                }

                if (!string.IsNullOrWhiteSpace(isvcMethods))
                {
                    WriteStringLine(isvcMethods);
                    WriteLine();
                }

                if (!string.IsNullOrWhiteSpace(listTypes))
                {
                    WriteStringLine(@"// #region LISTS REGION");
                    WriteLine();

                    WriteStringLine(listTypes);

                    WriteLine();
                    WriteStringLine(@"// #endregion LISTS REGION");
                    WriteLine();
                }

                //this.WriteStringLine(this.createQueryNames());

                ComplexTypeBuilder ctbuilder = new(dotNet2TS) { UseComplexPropertyProxies = UseComplexPropertyProxies };

                _dbSets.ForEach(dbSetInfo =>
                {
                    foreach (var fieldInfo in dbSetInfo.fieldInfos)
                    {
                        if (fieldInfo.fieldType == FieldType.Object)
                        {
                            ctbuilder.CreateComplexType(dbSetInfo, fieldInfo, 0);
                        }
                    }
                    ;
                });

                string complexTypes = ctbuilder.GetComplexTypes();

                if (!string.IsNullOrWhiteSpace(complexTypes))
                {
                    WriteStringLine(@"// #region COMPLEX TYPES REGION");
                    WriteLine();

                    WriteStringLine(complexTypes);
                    WriteLine();

                    WriteStringLine(@"// #endregion COMPLEX TYPES REGION");
                    WriteLine();
                }

                WriteStringLine(@"// #region DBSETS REGION");
                WriteLine();

                _dbSets.ForEach(dbSetInfo =>
                {
                    EntityDefinition entityDef = CreateEntityType(dbSetInfo, dotNet2TS);
                    WriteStringLine(entityDef.interfaceDefinition);
                    WriteLine();
                    WriteStringLine(entityDef.entityDefinition);
                    WriteLine();
                    WriteStringLine(CreateDbSetType(entityDef, dbSetInfo, dotNet2TS));
                    WriteLine();
                });

                WriteStringLine(@"// #endregion DBSETS REGION");
                WriteLine();

                WriteStringLine(CreateIAssocs());
                WriteLine();
                WriteStringLine(CreateDbContextType());
                WriteLine();

                return _sb.ToString();
            }
        }

        private string CreateHeader()
        {
            Dictionary<string, Func<TemplateParser.Context, string>> dic = [];
            StringBuilder sb = new();
            sb.AppendLine($"import * as RIAPP from \"{_jriappImportPath}\";");

            foreach (string str in _metadata.TypeScriptImports)
            {
                sb.AppendLine($"import {str};");
            }
            string imports = sb.ToString();
            dic.Add("IMPORTS", (context) => imports);
            return new CodeGenTemplate("Header.txt").ToString(dic);
        }

        private string CreateDbSetProps()
        {
            StringBuilder sb = new(512);
            _dbSets.ForEach(dbSetInfo =>
            {
                string dbSetType = GetDbSetTypeName(dbSetInfo.dbSetName);
                sb.AppendFormat("\tget {0}() {{ return this.getDbSet(\"{0}\") as unknown as {1}; }}", dbSetInfo.dbSetName, dbSetType);
                sb.AppendLine();
            });

            return TrimEnd(sb.ToString());
        }

        private string CreateIAssocs()
        {
            StringBuilder sb = new(512);
            sb.AppendLine("export interface IAssocs");
            sb.AppendLine("{");
            foreach (Association assoc in _associations)
            {
                sb.AppendFormat("\tget{0}: {1};", assoc.name, "()=> RIAPP.Association");
                sb.AppendLine();
            }
            sb.AppendLine("}");
            return sb.ToString();
        }

        private string _CreateParamSignature(ParamMetadata paramInfo, DotNet2TS dotNet2TS)
        {
            return string.Format("{0}{1}: {2}{3};", paramInfo.name, paramInfo.isNullable ? "?" : "",
                paramInfo.dataType == DataType.None
                    ? dotNet2TS.RegisterType(paramInfo.GetParameterType())
                    : DotNet2TS.DataTypeToTypeName(paramInfo.dataType),
                paramInfo.dataType != DataType.None && paramInfo.isArray ? "[]" : "");
        }

        /// <summary>Registers types referenced by method arguments before emitting signatures.</summary>
        /// <param name="dotNet2TS">Type mapper shared by the generated declarations.</param>
        private void ProcessMethodArgs(DotNet2TS dotNet2TS)
        {
            foreach (MethodDescription methodInfo in _metadata.GetInvokeMethods())
            {
                if (methodInfo.parameters.Count > 0)
                {
                    methodInfo.parameters.ForEach(paramInfo =>
                    {
                        //if this is complex type parse parameter to create its typescript interface
                        if (paramInfo.dataType == DataType.None)
                        {
                            dotNet2TS.RegisterType(paramInfo.GetParameterType());
                        }
                    });
                }
            }
        }

        private string CreateISvcMethods(DotNet2TS dotNet2TS)
        {
            StringBuilder sbISvcMeth = new(512);
            sbISvcMeth.AppendLine("export interface ISvcMethods");
            sbISvcMeth.AppendLine("{");
            StringBuilder sbArgs = new(255);
            List<MethodDescription> svcMethods = [.. _metadata
                .GetInvokeMethods()
                .OrderBy(m => m.methodName)];
                

            svcMethods.ForEach(methodInfo =>
            {
                sbArgs.Length = 0;
                if (methodInfo.parameters.Count > 0)
                {
                    sbArgs.AppendLine("(args: {");

                    methodInfo.parameters.ForEach(paramInfo =>
                    {
                        sbArgs.Append("\t\t");
                        sbArgs.AppendFormat(_CreateParamSignature(paramInfo, dotNet2TS));
                        sbArgs.AppendLine();
                    });

                    if (methodInfo.methodResult)
                    {
                        sbArgs.Append("\t}) => Promise<");
                        sbArgs.Append(dotNet2TS.RegisterType(methodInfo.GetMethodData().MethodInfo.ReturnType.GetTaskResultType()));
                        sbArgs.Append('>');
                    }
                    else
                    {
                        sbArgs.Append("\t}) => Promise<void>");
                    }
                }
                else
                {
                    if (methodInfo.methodResult)
                    {
                        sbArgs.Append("() => Promise<");
                        sbArgs.Append(dotNet2TS.RegisterType(methodInfo.GetMethodData().MethodInfo.ReturnType.GetTaskResultType()));
                        sbArgs.Append('>');
                    }
                    else
                    {
                        sbArgs.Append("() => Promise<void>");
                    }
                }

                sbISvcMeth.AppendFormat("\t{0}: {1};", methodInfo.methodName, sbArgs.ToString());
                sbISvcMeth.AppendLine();
            });

            sbISvcMeth.AppendLine("}");

            return TrimEnd(sbISvcMeth.ToString());
        }

        private string CreateClientTypes(DotNet2TS dotNet2TS)
        {
            StringBuilder sb = new(1024);

            for (int i = 0; i < _clientTypes.Count; ++i)
            {
                Type type = _clientTypes[i];
                sb.Append(CreateClientType(type, dotNet2TS));
            }

            return TrimEnd(sb.ToString());
        }

        private string CreateDictionary(string name, string keyName, string itemName, string properties, List<PropertyInfo> propList, DotNet2TS dotNet2TS)
        {
            PropertyInfo pkProp = propList.Where(propInfo => keyName == propInfo.Name).SingleOrDefault() ??
                throw new Exception(string.Format("Dictionary item does not have a property with a name {0}", keyName));

            string pkVals = pkProp.Name.ToCamelCase() + ": " + dotNet2TS.RegisterType(pkProp.PropertyType);

            Dictionary<string, Func<TemplateParser.Context, string>> dic = new()
            {
                { "DICT_NAME", (context) => name },
                { "ITEM_TYPE_NAME", (context) => string.Format("{0}", itemName) },
                { "INTERFACE_NAME", (context) => itemName },
                { "PROPS", (context) => properties },
                { "KEY_NAME", (context) => keyName },
                { "PK_VALS", (context) => pkVals }
            };

            return _dictionaryTemplate.ToString(dic);
        }

        private string CreateList(string name, string itemName, string properties)
        {
            Dictionary<string, Func<TemplateParser.Context, string>> dic = new()
            {
                { "LIST_NAME", (context) => name },
                { "ITEM_TYPE_NAME", (context) => string.Format("{0}", itemName) },
                { "INTERFACE_NAME", (context) => itemName },
                { "PROP_INFOS", (context) => properties }
            };

            return _listTemplate.ToString(dic);
        }

        private string CreateListItem(string itemName, List<PropertyInfo> propInfos, DotNet2TS dotNet2TS)
        {
            StringBuilder sbProps = new(512);
            propInfos.ForEach(propInfo =>
            {
                sbProps.AppendLine(string.Format("\tget {0}():{1} {{ return <{1}>this._aspect._getProp('{0}'); }}",
                    propInfo.Name, dotNet2TS.RegisterType(propInfo.PropertyType)));
                sbProps.AppendLine(string.Format("\tset {0}(v:{1}) {{ this._aspect._setProp('{0}', v); }}",
                    propInfo.Name, dotNet2TS.RegisterType(propInfo.PropertyType)));
            });

            Dictionary<string, Func<TemplateParser.Context, string>> dic = new()
            {
                { "LIST_ITEM_NAME", (context) => string.Format("{0}", itemName) },
                { "INTERFACE_NAME", (context) => itemName },
                { "ITEM_PROPS", (context) => sbProps.ToString() }
            };

            return _listItemTemplate.ToString(dic);
        }

        private string CreateClientType(Type type, DotNet2TS dotNet2TS)
        {
            DictionaryAttribute dictAttr = type.GetCustomAttributes(typeof(DictionaryAttribute), false)
                    .OfType<DictionaryAttribute>()
                    .FirstOrDefault();
            ListAttribute listAttr = type.GetCustomAttributes(typeof(ListAttribute), false).OfType<ListAttribute>().FirstOrDefault();

            if (dictAttr != null && dictAttr.KeyName == null)
            {
                throw new ArgumentException("DictionaryAttribute KeyName property must not be null");
            }

            StringBuilder sb = new(512);
            string dictName = null;
            string listName = null;
            if (dictAttr != null)
            {
                dictName = dictAttr.DictionaryName ?? $"{type.Name}Dict";
            }

            if (listAttr != null)
            {
                listName = listAttr.ListName ?? $"{type.Name}List";
            }

            bool isListItem = dictAttr != null || listAttr != null;
            string valsName = dotNet2TS.RegisterType(type);

            //can return here if no need to create Dictionary or List
            if (!type.IsClass || !isListItem)
            {
                return sb.ToString();
            }

            string itemName = $"{type.Name}ListItem";
            List<PropertyInfo> propInfos = [.. type.GetProperties()];
            string list_properties = string.Empty;

            #region Define fn_Properties

            Func<List<PropertyInfo>, string> fn_Properties = props =>
            {
                StringBuilder sbProps = new(256);

                sbProps.Append('[');
                bool isFirst = true;

                props.ForEach(propInfo =>
                {
                    if (!isFirst)
                    {
                        sbProps.Append(',');
                    }

                    DataType dataType = DataType.None;

                    try
                    {
                        dataType = propInfo.PropertyType.IsArrayType() ? DataType.None : dotNet2TS.DataTypeFromDotNetType(propInfo.PropertyType);
                    }
                    catch (UnsupportedTypeException)
                    {
                        dataType = DataType.None;
                    }

                    sbProps.Append('{');
                    sbProps.Append(string.Format("name:'{0}',dtype:'{1}'", propInfo.Name, Enum.GetName(dataType)));
                    sbProps.Append('}');
                    isFirst = false;
                });

                sbProps.Append(']');

                return sbProps.ToString();
            };

            #endregion

            if (dictAttr != null || listAttr != null)
            {
                sb.AppendLine(CreateListItem(itemName, propInfos, dotNet2TS));
                sb.AppendLine();
                list_properties = fn_Properties(propInfos);
            }

            if (dictAttr != null)
            {
                sb.AppendLine(CreateDictionary(dictName, dictAttr.KeyName, itemName, list_properties, propInfos, dotNet2TS));
                sb.AppendLine();
            }

            if (listAttr != null)
            {
                sb.AppendLine(CreateList(listName, itemName, list_properties));
                sb.AppendLine();
            }


            return sb.ToString();
        }

        private string CreateDbSetQueries(DbSetInfo dbSetInfo, DotNet2TS dotNet2TS)
        {
            StringBuilder sb = new(256);
            StringBuilder sbArgs = new(256);
            IEnumerable<MethodDescription> queries = _metadata.GetQueryMethods(dbSetInfo.dbSetName);
            string entityInterfaceName = GetEntityInterfaceName(dbSetInfo.dbSetName);

            foreach (MethodDescription methodDescription in queries)
            {
                sbArgs.Length = 0;
                sbArgs.AppendLine("args?: {");
                int cnt = 0;
                methodDescription.parameters.ForEach(paramInfo =>
                {
                    sbArgs.Append("\t\t");
                    sbArgs.AppendFormat(_CreateParamSignature(paramInfo, dotNet2TS));
                    sbArgs.AppendLine();
                    ++cnt;
                });
                sbArgs.Append("\t}");
                if (cnt == 0)
                {
                    sbArgs.Length = 0;
                }
                sb.AppendFormat("\tcreate{0}Query({1}): RIAPP.DataQuery<{2}>", methodDescription.methodName, sbArgs.ToString(), entityInterfaceName);
                sb.AppendLine();
                sb.Append("\t{");
                sb.AppendLine();
                if (sbArgs.Length > 0)
                {
                    sb.AppendFormat("\t\tvar query = this.createQuery('{0}');", methodDescription.methodName);
                    sb.AppendLine();
                    sb.AppendLine("\t\tquery.params = args ?? {};");
                    sb.AppendLine("\t\treturn query;");
                }
                else
                {
                    sb.AppendFormat("\t\treturn this.createQuery('{0}');", methodDescription.methodName);
                    sb.AppendLine();
                }
                sb.AppendLine("\t}");
            }
            ;

            return TrimEnd(sb.ToString());
        }

        private string CreateCalcFields(DbSetInfo dbSetInfo, DotNet2TS dotNet2TS)
        {
            string entityType = GetEntityTypeName(dbSetInfo.dbSetName);
            string entityInterfaceName = GetEntityInterfaceName(dbSetInfo.dbSetName);
            StringBuilder sb = new(256);

            foreach (var fieldInfo in dbSetInfo.fieldInfos)
            {
                _dataHelper.ForEachFieldInfo("", fieldInfo, (fullName, f) =>
                {
                    if (f.fieldType == FieldType.Calculated)
                    {
                        sb.AppendFormat("\tdefine{0}Field(getFunc: (item: {1}) => {2})", fullName.ToPascalCase().Replace('.', '_'),
                            entityInterfaceName, GetFieldDataType(dbSetInfo, f, dotNet2TS));
                        sb.Append(" { ");
                        sb.AppendFormat("this.defineCalculatedField('{0}', getFunc);", fullName);
                        sb.Append(" }");
                        sb.AppendLine();
                    }
                });
            }

            return TrimEnd(sb.ToString());
        }

        private string CreateDbContextType()
        {
            StringBuilder sb = new(512);
            string[] dbSetNames = [.. _dbSets.Select(d => d.dbSetName)];
            StringBuilder sbCreateDbSets = new(512);
            _dbSets.ForEach(dbSetInfo =>
            {
                string dbSetType = GetDbSetTypeName(dbSetInfo.dbSetName);
                sbCreateDbSets.AppendFormat("\t\tthis._createDbSet(\"{0}\", (options) => new {1}(options) as any);", dbSetInfo.dbSetName, dbSetType);
                sbCreateDbSets.AppendLine();
            });

            Dictionary<string, Func<TemplateParser.Context, string>> dic = new()
            {
                { "DBSETS_NAMES", (context) => _serializer.Serialize(dbSetNames) },
                { "DBSETS_PROPS", (context) => CreateDbSetProps() },
                { "DBSETS", (context) => sbCreateDbSets.ToString().Trim('\r', '\n', ' ') },
                { "TIMEZONE", (context) => DateTimeHelper.GetTimezoneOffset().ToString() },
                { "ASSOCIATIONS", (context) => _serializer.Serialize(_associations) },
                { "METHODS", (context) => _serializer.Serialize(_metadata.MethodDescriptions.OrderByDescending(m => m.isQuery).ThenBy(m => m.methodName)) }
            };

            return new CodeGenTemplate("DbContext.txt").ToString(dic);
        }


        private class EntityDefinition
        {
            /// <summary>Names the generated interface for an entity.</summary>
            public string interfaceName;
            /// <summary>Names the generated entity implementation.</summary>
            public string entityName;
            /// <summary>Holds the source for the entity implementation.</summary>
            public string entityDefinition;
            /// <summary>Holds the source for the entity interface.</summary>
            public string interfaceDefinition;
        }

        private string CreateDbSetType(EntityDefinition entityDef, DbSetInfo dbSetInfo, DotNet2TS dotNet2TS)
        {
            StringBuilder sb = new(512);
            string dbSetType = GetDbSetTypeName(dbSetInfo.dbSetName);
            List<Association> childAssoc = [.. _associations.Where(assoc => assoc.childDbSetName == dbSetInfo.dbSetName)];
            List<Association> parentAssoc = [.. _associations.Where(assoc => assoc.parentDbSetName == dbSetInfo.dbSetName)];
            IFieldsList fieldInfos = dbSetInfo.fieldInfos;

            Field[] pkFields = dbSetInfo.GetPKFields();
            string pkVals = "";

            foreach (Field pkField in pkFields)
            {
                if (!string.IsNullOrEmpty(pkVals))
                {
                    pkVals += ", ";
                }

                pkVals += pkField.fieldName.ToCamelCase() + ": " + GetFieldDataType(dbSetInfo, pkField, dotNet2TS);
            }

            Dictionary<string, Func<TemplateParser.Context, string>> dic = new()
            {
                { "DBSET_NAME", (context) => dbSetInfo.dbSetName },
                { "DBSET_TYPE", (context) => dbSetType },
                { "ENTITY_NAME", (context) => entityDef.entityName },
                {
                    "DBSET_INFO",
                    (context) =>
                     {
                        //we are making copy of the object, in order that we don't change original object
                        //while it can be accessed by other threads
                        //we change our own copy, making it threadsafe
                        //serialze with empty field infos
                        DbSetInfo copy = new(dbSetInfo, []);
                        return _serializer.Serialize(copy);
                     }
                },
                { "FIELD_INFOS", (context) => _serializer.Serialize(dbSetInfo.fieldInfos) },
                { "CHILD_ASSOC", (context) => _serializer.Serialize(childAssoc) },
                { "PARENT_ASSOC", (context) => _serializer.Serialize(parentAssoc) },
                { "QUERIES", (context) => CreateDbSetQueries(dbSetInfo, dotNet2TS) },
                { "CALC_FIELDS", (context) => CreateCalcFields(dbSetInfo, dotNet2TS) },
                { "PK_VALS", (context) => pkVals }
            };

            return _dbSetTemplate.ToString(dic);
        }

        private string CreateEntityInterface(EntityDefinition entityDef, string valsFields, string entityFields)
        {
            Dictionary<string, Func<TemplateParser.Context, string>> dic = new()
            {
                { "VALS_NAME", (context) => $"I{entityDef.interfaceName}" },
                { "INTERFACE_NAME", (context) => entityDef.interfaceName },
                { "VALS_FIELDS", (context) => valsFields },
                { "ENTITY_FIELDS", (context) => entityFields }
            };

            return TrimEnd(_entityIntfTemplate.ToString(dic));
        }

        private EntityDefinition CreateEntityType(DbSetInfo dbSetInfo, DotNet2TS dotNet2TS)
        {
            EntityDefinition entityDef = new();

            string dbSetType = GetDbSetTypeName(dbSetInfo.dbSetName);
            entityDef.interfaceName = GetEntityInterfaceName(dbSetInfo.dbSetName);
            entityDef.entityName = GetEntityTypeName(dbSetInfo.dbSetName);

            IFieldsList fieldInfos = dbSetInfo.fieldInfos;
            StringBuilder sbFields = new();
            StringBuilder sbFieldsDef = new();
            StringBuilder sbFieldsInit = new();

            StringBuilder sbEntityFields = new();
            StringBuilder sbValsFields = new();

            if (dotNet2TS.IsTypeNameRegistered(entityDef.entityName))
            {
                throw new ApplicationException(
                    string.Format("Names collision. Name '{0}' can not be used for an entity type's name because this name is used for a client's type.",
                        entityDef.interfaceName));
            }

            void AddCalculatedField(Field f)
            {
                string dataType = GetFieldDataType(dbSetInfo, f, dotNet2TS);
                sbFields.AppendFormat("\tget {0}(): {1} {{ return this._aspect._getCalcFieldVal('{0}'); }}", f.fieldName,
                    dataType);
                sbFields.AppendLine();

                sbEntityFields.AppendFormat("\treadonly {0}: {1};", f.fieldName, dataType);
                sbEntityFields.AppendLine();
            }

            void AddNavigationField(Field f)
            {
                string dataType = GetFieldDataType(dbSetInfo, f, dotNet2TS);
                sbFields.AppendFormat("\tget {0}(): {1} {{ return this._aspect._getNavFieldVal('{0}'); }}", f.fieldName,
                    dataType);
                sbFields.AppendLine();
                //no writable properties to ParentToChildren navigation fields
                bool isReadonly = dataType.EndsWith("[]");
                if (!isReadonly)
                {
                    sbFields.AppendFormat("\tset {0}(v: {1}) {{ this._aspect._setNavFieldVal('{0}',v); }}", f.fieldName,
                        dataType);
                    sbFields.AppendLine();
                }

                sbEntityFields.AppendFormat("\t{0}{1}: {2};", isReadonly ? "readonly " : "", f.fieldName, dataType);
                sbEntityFields.AppendLine();
            }

            void AddComplexTypeField(Field f)
            {
                string dataType = GetFieldDataType(dbSetInfo, f, dotNet2TS);

                sbFields.AppendFormat("\tget {0}(): {1} {{ if (!this._{0}) {{this._{0} = new {1}('{0}', this._aspect);}} return this._{0}; }}",
                    f.fieldName, dataType);
                sbFields.AppendLine();
                sbFieldsDef.AppendFormat("\tprivate _{0}: {1} | null = null;", f.fieldName, dataType);
                sbFieldsDef.AppendLine();
                sbFieldsInit.AppendFormat("\t\tthis._{0} = null;", f.fieldName);
                sbFieldsInit.AppendLine();

                sbValsFields.AppendFormat("\treadonly {0}: {1};", f.fieldName, dataType);
                sbValsFields.AppendLine();
            }

            void AddSimpleField(Field f)
            {
                string dataType = GetFieldDataType(dbSetInfo, f, dotNet2TS);
                sbFields.AppendFormat("\tget {0}(): {1} {{ return this._aspect._getFieldVal('{0}'); }}", f.fieldName,
                    dataType);
                sbFields.AppendLine();
                if (!f.isReadOnly || f.allowClientDefault)
                {
                    sbFields.AppendFormat("\tset {0}(v: {1}) {{ this._aspect._setFieldVal('{0}',v); }}", f.fieldName,
                        dataType);
                    sbFields.AppendLine();
                }

                sbValsFields.AppendFormat("\t{0}{1}: {2};", (!f.isReadOnly || f.allowClientDefault) ? "" : "readonly ", f.fieldName, dataType);
                sbValsFields.AppendLine();
            }

            foreach (var fieldInfo in fieldInfos)
            {
                if (fieldInfo.fieldType == FieldType.Calculated)
                {
                    AddCalculatedField(fieldInfo);
                }
                else if (fieldInfo.fieldType == FieldType.Navigation)
                {
                    AddNavigationField(fieldInfo);
                }
                else if (fieldInfo.fieldType == FieldType.Object)
                {
                    AddComplexTypeField(fieldInfo);
                }
                else
                {
                    AddSimpleField(fieldInfo);
                }
            }

            Dictionary<string, Func<TemplateParser.Context, string>> dic = new()
            {
                { "DBSET_NAME", (context) => dbSetInfo.dbSetName },
                { "DBSET_TYPE", (context) => dbSetType },
                { "ENTITY_NAME", (context) => entityDef.entityName },
                { "INTERFACE_NAME", (context) => entityDef.interfaceName },
                { "ENTITY_FIELDS", (context) => TrimEnd(sbFields.ToString()) },
                { "FIELDS_DEF", (context) => TrimEnd(sbFieldsDef.ToString()) },
                { "FIELDS_INIT", (context) => TrimEnd(sbFieldsInit.ToString()) }
            };

            entityDef.entityDefinition = TrimEnd(_entityTemplate.ToString(dic));
            entityDef.interfaceDefinition = CreateEntityInterface(entityDef, TrimEnd(sbValsFields.ToString()), TrimEnd(sbEntityFields.ToString()));

            return entityDef;
        }

        internal static string GetFieldDataType(DbSetInfo dbSetInfo, Field fieldInfo, DotNet2TS dotNet2TS = null)
        {
            string result;
            DataType dataType = fieldInfo.dataType;

            if (fieldInfo.fieldType == FieldType.Navigation)
            {
                result = fieldInfo.GetTypeScriptDataType();
            }
            else if (fieldInfo.fieldType == FieldType.Object)
            {
                result = fieldInfo.GetTypeScriptDataType();
            }
            else if (dataType == DataType.None && !string.IsNullOrWhiteSpace(fieldInfo.GetDataTypeName()))
            {
                result = fieldInfo.GetDataTypeName();
            }
            else
            {
                string type = GetEnumNames(dbSetInfo, fieldInfo, dotNet2TS) ?? DotNet2TS.DataTypeToTypeName(dataType);
                result = fieldInfo.isNullable ? $"{type} | null" : type;
            }

            return result;
        }

        internal static string GetEnumNames(DbSetInfo dbSetInfo, Field field, DotNet2TS dotNet2TS)
        {
            if (field.dataType != DataType.String || dbSetInfo._EntityType == null)
            {
                return null;
            }

            Type type = dbSetInfo._EntityType;
            foreach (string part in (field.GetFullName() ?? field.fieldName).Split('.'))
            {
                Type property = type.GetProperty(part)?.PropertyType;
                if (property == null)
                {
                    return null;
                }
                type = Nullable.GetUnderlyingType(property) ?? property;
            }

            return type.IsEnum ? dotNet2TS?.GetEnumAlias(type) ?? string.Join(" | ", Enum.GetNames(type).Select(name => $"'{name}'")) : null;
        }

        /// <summary>Derives the client set type from a metadata name.</summary>
        /// <param name="dbSetName">Metadata name of the entity set.</param>
        /// <returns>The generated set type name.</returns>
        public static string GetDbSetTypeName(string dbSetName)
        {
            return string.Format("{0}Db", dbSetName);
        }

        /// <summary>Derives the client entity class name.</summary>
        /// <param name="dbSetName">Metadata name of the entity set.</param>
        /// <returns>The generated class name.</returns>
        public static string GetEntityTypeName(string dbSetName)
        {
            return string.Format("{0}", dbSetName);
        }

        /// <summary>Derives the client entity interface name.</summary>
        /// <param name="dbSetName">Metadata name of the entity set.</param>
        /// <returns>The generated interface name.</returns>
        public static string GetEntityInterfaceName(string dbSetName)
        {
            return string.Format("{0}", dbSetName);
        }
    }
}
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using RIAPP.DataService.Core;
using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.EFCore.Utils;
using RIAPP.DataService.Utils.Extensions;
using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Linq;
using System.Reflection;
using System.Threading.Tasks;
using System.Transactions;
using DataType = RIAPP.DataService.Core.Types.DataType;

namespace RIAPP.DataService.EFCore
{
    /// <summary>Provides model discovery and transactional persistence for a domain service backed by <typeparamref name="TDB"/>.</summary>
    /// <typeparam name="TDB">EF Core context used by the domain service.</typeparam>
    /// <param name="serviceContainer">Dependencies for the current domain service.</param>
    /// <param name="db">Optional context supplied and disposed by the caller.</param>
    public abstract class EFDomainService<TDB>(IServiceContainer serviceContainer, TDB db = default(TDB)) : BaseDomainService(serviceContainer)
       where TDB : DbContext
    {
        private bool _ownsDb;

        /// <summary>Gets the supplied context or lazily creates and retains a service-owned context.</summary>
        /// <value>The same context for the service lifetime. The caller retains ownership of an injected context.</value>
        public TDB DB
        {
            get
            {
                if (db == null)
                {
                    db = CreateDataContext();
                    if (db != null)
                    {
                        _ownsDb = true;
                    }
                }
                return db;
            }
        }

        /// <summary>Releases the context created by this service and delegates remaining cleanup to the base service.</summary>
        /// <param name="isDisposing">True for explicit disposal of managed resources.</param>
        protected override void Dispose(bool isDisposing)
        {
            if (db != null && _ownsDb)
            {
                db.Dispose();
                db = null;
                _ownsDb = false;
            }

            base.Dispose(isDisposing);
        }

        #region Overridable Methods
        /// <summary>Creates the context on first access when none was supplied.</summary>
        /// <returns>A new service-owned context constructed using its public parameterless constructor.</returns>
        protected virtual TDB CreateDataContext()
        {
            return Activator.CreateInstance<TDB>();
        }


        /// <summary>Validates tracked changes and saves them in an independent transaction.</summary>
        /// <returns>A task that completes after the transaction scope has completed and been disposed.</returns>
        /// <remarks>The scope uses RequiresNew, read committed isolation, a one-minute timeout and asynchronous flow. Validation precedes SaveChangesAsync. Only a successful save completes the scope.</remarks>
        /// <exception cref="RIAPP.DataService.Core.Exceptions.ConcurrencyException">EF reports a concurrent change or deletion. The inner exception retains the provider failure.</exception>
        protected override async Task ExecuteChangeSet()
        {
            try
            {
                using (TransactionScope transScope = new TransactionScope(TransactionScopeOption.RequiresNew,
                    new TransactionOptions
                    {
                        IsolationLevel = IsolationLevel.ReadCommitted,
                        Timeout = TimeSpan.FromMinutes(1.0)
                    }, TransactionScopeAsyncFlowOption.Enabled))
                {
                    this.ValidateEntities();

                    await DB.SaveChangesAsync();

                    transScope.Complete();
                }
            }
            catch (DbUpdateConcurrencyException ex)
            {
                throw new ConcurrencyException("The record was changed or removed. Reload the data and try again.", ex);
            }
        }

        /// <summary>Builds entity sets and associations from the selected EF Core model types.</summary>
        /// <param name="isDraft">Draft flag accepted by the base contract. Both modes inspect the same model.</param>
        /// <param name="dataServiceEntityTypes">Optional subset of CLR entity types to include.</param>
        /// <returns>Design-time metadata with primary key components in model order.</returns>
        /// <remarks>Only non-owned roots become sets. A foreign key with either navigation can describe a relationship between selected sets. Owned references expand into nested fields. Owned collections and back references are skipped.</remarks>
        protected override DesignTimeMetadata GetDesignTimeMetadata(bool isDraft, List<Type> dataServiceEntityTypes = null)
        {
            DesignTimeMetadata metadata = new DesignTimeMetadata();
            HashSet<Type> chosenTypes = dataServiceEntityTypes?.ToHashSet();
            var entities = DB.Model.GetEntityTypes().Where(e => !e.IsOwned()
                && (chosenTypes == null || chosenTypes.Contains(e.ClrType))).ToHashSet();
            foreach (var entity in entities)
            {
                DbSetInfo dbSetInfo = new(entity.ClrType.Name, GenerateFieldInfos(entity));
                dbSetInfo.SetEntityType(entity.ClrType);
                metadata.DbSets.Add(dbSetInfo);
                foreach (var key in entity.GetForeignKeys())
                {
                    if (!key.IsOwnership && entities.Contains(key.PrincipalEntityType)
                        && (key.DependentToPrincipal != null || key.PrincipalToDependent != null))
                        GenerateAssociation(metadata, key);
                }
            }
            return metadata;
        }

        #endregion

        #region helper methods
        #region Complex Type Fields
        /// <summary>Applies column, length and mapping attributes to a nested field.</summary>
        /// <param name="fieldInfo">Metadata governing the field's representation.</param>
        /// <param name="propInfo">Reflected property to describe.</param>
        private void UpdateNestedFieldInfo(Field fieldInfo, PropertyInfo propInfo)
        {
            fieldInfo.fieldType = FieldType.None;

            ColumnAttribute colAttr = propInfo.GetCustomAttributes<ColumnAttribute>().FirstOrDefault();
            if (colAttr != null && !string.IsNullOrEmpty(colAttr.TypeName))
            {
                if (colAttr.TypeName.ToLower() == "date")
                {
                    fieldInfo.dataType = DataType.Date;
                }
            }

            fieldInfo.isNullable = propInfo.PropertyType.IsNullableType() || (propInfo.PropertyType == typeof(string) && !propInfo.GetCustomAttributes<RequiredAttribute>().Any());
            fieldInfo.isReadOnly = fieldInfo.isAutoGenerated || propInfo.GetSetMethod() == null;

            StringLengthAttribute strLenAttr = propInfo.GetCustomAttributes<StringLengthAttribute>().FirstOrDefault();
            if (strLenAttr != null && strLenAttr.MaximumLength > 0)
            {
                fieldInfo.maxLength = strLenAttr.MaximumLength;
            }
            else
            {
                MaxLengthAttribute maxLenAttr = propInfo.GetCustomAttributes<MaxLengthAttribute>().FirstOrDefault();
                if (maxLenAttr != null && maxLenAttr.Length > 0)
                {
                    fieldInfo.maxLength = maxLenAttr.Length;
                }
            }

            NotMappedAttribute notmappedAttr = propInfo.GetCustomAttributes<NotMappedAttribute>().FirstOrDefault();
            if (notmappedAttr != null)
            {
                fieldInfo.fieldType = FieldType.ServerCalculated;
            }
        }

        /// <summary>Populates fields for supported properties of a nested CLR object.</summary>
        /// <param name="parentField">Complex field that receives the nested definitions.</param>
        /// <param name="nestedType">CLR type of the nested object.</param>
        private void GenerateNestedFieldInfos(Field parentField, Type nestedType)
        {
            PropertyInfo[] nestedProps = [.. nestedType.GetProperties(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)];
            DataService.Utils.IValueConverter valueConverter = ServiceContainer.ValueConverter;

            foreach (PropertyInfo propInfo in nestedProps)
            {
                bool isContinue = false;
                Field fieldInfo = new Field { fieldName = propInfo.Name };
                try
                {
                    fieldInfo.dataType = propInfo.PropertyType.IsArrayType() ? DataType.None : valueConverter.DataTypeFromType(propInfo.PropertyType);
                }
                catch (UnsupportedTypeException)
                {
                    if (propInfo.PropertyType.IsClass)
                    {
                        // complex Type field
                        GenerateNestedFieldInfos(fieldInfo, propInfo.PropertyType);
                    }
                    else
                    {
                        isContinue = true;
                    }
                }

                if (isContinue)
                {
                    continue;
                }

                if (fieldInfo.fieldType != FieldType.Object)
                {
                    UpdateNestedFieldInfo(fieldInfo, propInfo);
                }

                parentField.fieldType = FieldType.Object;
                parentField.nested.Add(fieldInfo);
            }
        }
        #endregion

        /// <summary>Adds a relationship between selected entity sets using the foreign key and available navigations.</summary>
        /// <param name="metadata">Design-time schema receiving the association.</param>
        /// <param name="key">Foreign key connecting the dependent and principal entity types.</param>
        private static void GenerateAssociation(DesignTimeMetadata metadata, IForeignKey key)
        {
            string parent = key.PrincipalEntityType.ClrType.Name;
            string child = key.DeclaringEntityType.ClrType.Name;
            string toParent = key.DependentToPrincipal?.Name;
            string toChildren = key.PrincipalToDependent?.Name;
            string name = toParent != null && toChildren != null
                ? $"{toChildren}_{toParent}"
                : $"{parent}_{child}_{toParent ?? toChildren}";
            if (metadata.Associations.Any(a => a.name == name))
                return;

            Association association = new()
            {
                name = name,
                parentDbSetName = parent,
                childDbSetName = child,
                childToParentName = toParent,
                parentToChildrenName = toChildren
            };
            for (int i = 0; i < key.Properties.Count; i++)
            {
                association.fieldRels.Add(new FieldRel
                {
                    childField = key.Properties[i].Name,
                    parentField = key.PrincipalKey.Properties[i].Name
                });
            }
            metadata.Associations.Add(association);
        }

        /// <summary>Maps EF property constraints and persistence behavior to field metadata.</summary>
        /// <param name="fieldInfo">Metadata governing the field's representation.</param>
        /// <param name="edmProp">EF model property being inspected.</param>
        private void UpdateFieldInfo(Field fieldInfo, IProperty edmProp)
        {
            fieldInfo.isAutoGenerated = isAutoGenerated(edmProp);
            fieldInfo.isNullable = edmProp.IsNullable;
            fieldInfo.isReadOnly = edmProp.GetAfterSaveBehavior() == PropertySaveBehavior.Throw;
            fieldInfo.allowClientDefault = !fieldInfo.isAutoGenerated && fieldInfo.isReadOnly && edmProp.GetBeforeSaveBehavior() == PropertySaveBehavior.Save;
            int? maxLen = edmProp.GetMaxLength();
            if (maxLen.HasValue)
            {
                fieldInfo.maxLength = maxLen.Value;
            }

            if (edmProp.IsConcurrencyToken)
            {
                fieldInfo.fieldType = FieldType.RowTimeStamp;
            }
            else if (isNotMapped(edmProp))
            {
                fieldInfo.fieldType = FieldType.ServerCalculated;
            }
            else
            {
                fieldInfo.fieldType = FieldType.None;
            }
        }

        /// <summary>Builds scalar fields and nested fields for owned references.</summary>
        /// <param name="entity">EF entity type whose members are exposed.</param>
        /// <returns>The entity fields with key ordinals derived from the EF primary key.</returns>
        private FieldsList GenerateFieldInfos(IEntityType entity)
        {
            FieldsList fields = [];
            foreach (var navigation in entity.GetNavigations())
            {
                if (!navigation.ForeignKey.IsOwnership || navigation.IsOnDependent || navigation.IsCollection)
                    continue;

                Field owned = new() { fieldName = navigation.Name, fieldType = FieldType.Object };
                owned.nested.AddRange(GenerateFieldInfos(navigation.TargetEntityType));
                fields.Add(owned);
            }

            var converter = ServiceContainer.ValueConverter;
            var keys = entity.FindPrimaryKey()?.Properties.Where(p => !p.IsShadowProperty()).ToArray() ?? [];
            foreach (var property in entity.GetProperties().Where(p => !p.IsShadowProperty()))
            {
                Field field = new() { fieldName = property.Name };
                try
                {
                    field.dataType = property.ClrType.IsArrayType() ? DataType.None : converter.DataTypeFromType(property.ClrType);
                }
                catch (UnsupportedTypeException)
                {
                    if (!entity.IsOwned() || !property.ClrType.IsClass)
                        continue;
                    GenerateNestedFieldInfos(field, property.ClrType);
                }

                if (field.fieldType != FieldType.Object)
                {
                    UpdateFieldInfo(field, property);
                    int index = Array.IndexOf(keys, property);
                    if (!entity.IsOwned() && index >= 0)
                    {
                        field.isPrimaryKey = checked((short)(index + 1));
                        field.isReadOnly = true;
                    }
                }
                fields.Add(field);
            }
            return fields;
        }

        /// <summary>Checks whether EF generates the property on insertion.</summary>
        /// <param name="prop">EF model property being inspected.</param>
        /// <returns>True for properties configured with generation on add.</returns>
        private bool isAutoGenerated(IProperty prop)
        {
            return prop.ValueGenerated == ValueGenerated.OnAdd;
        }

        /// <summary>Checks whether EF ignores writes before and after saving.</summary>
        /// <param name="prop">EF model property being inspected.</param>
        /// <returns>True when both save behaviors ignore the property.</returns>
        private bool isNotMapped(IProperty prop)
        {
            return prop.GetBeforeSaveBehavior() == PropertySaveBehavior.Ignore && prop.GetAfterSaveBehavior() == PropertySaveBehavior.Ignore;
        }
        #endregion
    }
}

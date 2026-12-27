using Microsoft.AspNetCore.Authorization;
using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Resources;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core.Security
{
    /// <summary>Collects authorization attributes and derives operation permissions.</summary>
    public static class SecurityHelper
    {
        /// <summary>Resolves the named method on a handler type.</summary>
        /// <param name="type">CLR type to inspect.</param>
        /// <param name="name">Name used to identify the declaration.</param>
        /// <returns>The reflected method.</returns>
        public static MethodInfo GetMethodInfo(this Type type, string name)
        {
            MethodInfo meth = null;
            if (!string.IsNullOrEmpty(name))
            {
                meth = type.GetMethod(name);
            }

            return meth;
        }

        /// <summary>Reads access attributes applied to a method.</summary>
        /// <param name="method">Method whose access policy is evaluated.</param>
        /// <returns>The method's authorization descriptor.</returns>
        public static MethodAuthorization GetMethodAuthorization(this MethodInfoData method)
        {
            object[] attr = method.MethodInfo.GetCustomAttributes(false);
            MethodAuthorization methodAuthorization = new()
            {
                MethodName = method.MethodInfo.Name,
                AuthorizeData = Enumerable.Empty<IAuthorizeData>(),
                IsOverride = false,
                IsAllowAnonymous = attr.Where(a => a is IAllowAnonymous).Any()
            };

            if (methodAuthorization.IsAllowAnonymous)
            {
                return methodAuthorization;
            }

            IAuthorizeData[] attributes = [.. attr.Where(a => a is IAuthorizeData).Cast<IAuthorizeData>()];

            // the override attribute replaces all authorization for the method
            IEnumerable<IOverrideAuthorize> overrides = attributes.OfType<IOverrideAuthorize>();

            if (overrides.Any())
            {
                methodAuthorization.IsOverride = true;
                methodAuthorization.AuthorizeData = overrides;
                return methodAuthorization;
            }

            if (attributes.Any())
            {
                methodAuthorization.AuthorizeData = attributes;
            }

            return methodAuthorization;
        }

        /// <summary>Collects access rules declared by a manager.</summary>
        /// <param name="managerType">CLR type of the data manager.</param>
        /// <returns>The manager's authorization descriptor.</returns>
        public static DataManagerAuthorization GetDataManagerAuthorization(this Type managerType)
        {
            object[] attr = managerType.GetCustomAttributes(false);

            DataManagerAuthorization managerAuthorization = new()
            {
                ManagerType = managerType,
                AuthorizeData = Enumerable.Empty<IAuthorizeData>(),
                MethodsAuthorization = new MethodAuthorization[0],
                IsOverride = false,
                IsAllowAnonymous = attr.Where(a => a is IAllowAnonymous).Any()
            };

            if (managerAuthorization.IsAllowAnonymous)
            {
                return managerAuthorization;
            }

            IAuthorizeData[] attributes = [.. attr.Where(a => a is IAuthorizeData).Cast<IAuthorizeData>()];

            // the override attribute replaces all higher and the current authorization
            IEnumerable<IOverrideAuthorize> overrides = attributes.OfType<IOverrideAuthorize>();

            if (overrides.Any())
            {
                managerAuthorization.IsOverride = true;
                managerAuthorization.AuthorizeData = overrides;
                return managerAuthorization;
            }

            if (attributes.Any())
            {
                managerAuthorization.AuthorizeData = attributes;
            }

            return managerAuthorization;
        }

        /// <summary>Reads authorization requirements for a declaring type.</summary>
        /// <param name="instanceType">Type declaring the authorization attributes.</param>
        /// <returns>The applicable authorization attributes.</returns>
        public static IEnumerable<IAuthorizeData> GetTypeAuthorization(this Type instanceType)
        {
            IAuthorizeData[] attributes = [.. instanceType.GetCustomAttributes(false).Where(a => a is IAuthorizeData).Cast<IAuthorizeData>()];

            // the override attribute replaces all authorization
            IEnumerable<IOverrideAuthorize> overrides = attributes.OfType<IOverrideAuthorize>();
            if (overrides.Any())
            {
                return overrides;
            }

            return attributes;
        }

        /// <summary>Collects authorization requirements from participating data managers.</summary>
        /// <param name="methods">Methods whose authorization requirements apply.</param>
        /// <returns>Manager requirements, empty when no methods belong to a manager.</returns>
        private static IEnumerable<DataManagerAuthorization> _GetDataManagersAuthorization(IEnumerable<MethodInfoData> methods)
        {
            MethodInfoData[] selectedMethods = [.. methods.Where(m => m.IsInDataManager)];
            if (!selectedMethods.Any())
            {
                return Enumerable.Empty<DataManagerAuthorization>();
            }

            Dictionary<Type, DataManagerAuthorization> authorizationDict = [];
            Dictionary<Type, Dictionary<string, MethodAuthorization>> ownerMethodAuthorizationDict = [];

            foreach (MethodInfoData method in selectedMethods)
            {
                if (!authorizationDict.TryGetValue(method.OwnerType, out DataManagerAuthorization ownerAuthorization))
                {
                    ownerAuthorization = method.OwnerType.GetDataManagerAuthorization();
                    authorizationDict.Add(method.OwnerType, ownerAuthorization);
                }

                if (!ownerMethodAuthorizationDict.TryGetValue(method.OwnerType, out Dictionary<string, MethodAuthorization> methodAuthorizationDict))
                {
                    methodAuthorizationDict = [];
                    ownerMethodAuthorizationDict.Add(method.OwnerType, methodAuthorizationDict);
                }

                if (!methodAuthorizationDict.TryGetValue(method.MethodInfo.Name, out MethodAuthorization methodAuthorization))
                {
                    methodAuthorization = method.GetMethodAuthorization();
                    methodAuthorizationDict.Add(method.MethodInfo.Name, methodAuthorization);
                }
            }

            foreach (Type ownerType in authorizationDict.Keys)
            {
                authorizationDict[ownerType].MethodsAuthorization = [.. ownerMethodAuthorizationDict[ownerType].Values];
            }

            return [.. authorizationDict.Values];
        }

        /// <summary>Collects authorization requirements for the selected operations.</summary>
        /// <param name="methods">Methods whose authorization requirements apply.</param>
        /// <returns>Method-level authorization descriptors.</returns>
        private static IEnumerable<MethodAuthorization> _GetMethodsAuthorization(IEnumerable<MethodInfoData> methods)
        {
            MethodInfoData[] selectedMethods = [.. methods.Where(m => !m.IsInDataManager)];
            if (!selectedMethods.Any())
            {
                return Enumerable.Empty<MethodAuthorization>();
            }

            Dictionary<string, MethodAuthorization> methodAuthorizationDict = [];

            foreach (MethodInfoData method in selectedMethods)
            {
                if (!methodAuthorizationDict.TryGetValue(method.MethodInfo.Name, out MethodAuthorization methodAuthorization))
                {
                    methodAuthorization = method.GetMethodAuthorization();
                    methodAuthorizationDict.Add(method.MethodInfo.Name, methodAuthorization);
                }
            }

            return [.. methodAuthorizationDict.Values];
        }

        /// <summary>Combines service and operation requirements.</summary>
        /// <param name="serviceAuthorization">Requirements inherited from the domain service.</param>
        /// <param name="methods">Methods whose authorization requirements apply.</param>
        /// <returns>The authorization tree for the selected methods.</returns>
        public static AuthorizationTree GetAuthorizationTree(this IEnumerable<IAuthorizeData> serviceAuthorization, IEnumerable<MethodInfoData> methods)
        {
            return new AuthorizationTree
            {
                DataServiceAuthorization = serviceAuthorization,
                DataManagersAuthorization = _GetDataManagersAuthorization(methods),
                MethodsAuthorization = _GetMethodsAuthorization(methods)
            };
        }

        /// <summary>Resolves the operation that protects a submitted row change.</summary>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <param name="metadata">Resolved schema for the operation.</param>
        /// <param name="dbSetName">Metadata name of the entity set.</param>
        /// <returns>The handler descriptor for the row's change type.</returns>
        public static MethodInfoData GetCRUDMethodInfo(this RowInfo rowInfo, RunTimeMetadata metadata, string dbSetName)
        {
            MethodInfoData method = null;
            switch (rowInfo.changeType)
            {
                case ChangeType.Added:
                    method = metadata.GetOperationMethodInfo(dbSetName, MethodType.Insert);
                    break;
                case ChangeType.Deleted:
                    method = metadata.GetOperationMethodInfo(dbSetName, MethodType.Delete);
                    break;
                case ChangeType.Updated:
                    method = metadata.GetOperationMethodInfo(dbSetName, MethodType.Update);
                    break;
                default:
                    throw new DomainServiceException(string.Format(ErrorStrings.ERR_REC_CHANGETYPE_INVALID, dbSetName,
                        rowInfo.changeType));
            }
            return method;
        }

        /// <summary>Checks whether a registered row operation is available to the caller.</summary>
        /// <param name="authorizer">Evaluator for the caller's permissions.</param>
        /// <param name="metadata">Resolved schema for the operation.</param>
        /// <param name="dbSetName">Metadata name of the entity set.</param>
        /// <param name="methodType">Kind of operation to locate.</param>
        /// <returns>True when access is granted.</returns>
        public static async Task<bool> CanAccessOperation(this IAuthorizer authorizer, RunTimeMetadata metadata, string dbSetName, MethodType methodType)
        {
            MethodInfoData method = metadata.GetOperationMethodInfo(dbSetName, methodType);
            return method != null && await authorizer.CanAccessMethod(method);
        }

        /// <summary>Evaluates per-operation permissions for a set.</summary>
        /// <param name="authorizer">Evaluator for the caller's permissions.</param>
        /// <param name="metadata">Resolved schema for the operation.</param>
        /// <param name="dbSetName">Metadata name of the entity set.</param>
        /// <returns>The caller's row permissions.</returns>
        public static async Task<DbSetPermit> GetDbSetPermissions(this IAuthorizer authorizer, RunTimeMetadata metadata, string dbSetName)
        {
            return new DbSetPermit()
            {
                dbSetName = dbSetName,
                canAddRow = await authorizer.CanAccessOperation(metadata, dbSetName, MethodType.Insert),
                canEditRow = await authorizer.CanAccessOperation(metadata, dbSetName, MethodType.Update),
                canDeleteRow = await authorizer.CanAccessOperation(metadata, dbSetName, MethodType.Delete),
                canRefreshRow = await authorizer.CanAccessOperation(metadata, dbSetName, MethodType.Refresh)
            };
        }
    }
}
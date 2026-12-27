using Microsoft.AspNetCore.Authorization;
using System;
using System.Collections.Generic;

namespace RIAPP.DataService.Core.Security
{
    /// <summary>Groups authorization requirements by service, data manager and method.</summary>
    public class AuthorizationTree
    {
        /// <summary>Lists policies attached directly to the selected methods.</summary>
        public IEnumerable<MethodAuthorization> MethodsAuthorization;
        /// <summary>Lists policies attached to managers owning the methods.</summary>
        public IEnumerable<DataManagerAuthorization> DataManagersAuthorization;
        /// <summary>Provides the enclosing service requirements.</summary>
        public IEnumerable<IAuthorizeData> DataServiceAuthorization;
    }

    /// <summary>Describes authorization inherited from a data manager.</summary>
    public class DataManagerAuthorization
    {
        /// <summary>Indicates whether the manager overrides enclosing requirements.</summary>
        public bool IsOverride;
        /// <summary>Indicates whether the manager permits anonymous access.</summary>
        public bool IsAllowAnonymous;
        /// <summary>Lists policies attached to the manager's methods.</summary>
        public IEnumerable<MethodAuthorization> MethodsAuthorization;
        /// <summary>Identifies the manager declaring the methods.</summary>
        public Type ManagerType;
        /// <summary>Contains the manager's authorization attributes.</summary>
        public IEnumerable<IAuthorizeData> AuthorizeData;
    }

    /// <summary>Describes access requirements for one exposed method.</summary>
    public class MethodAuthorization
    {
        /// <summary>Indicates whether method requirements replace inherited ones.</summary>
        public bool IsOverride;
        /// <summary>Indicates whether the method permits anonymous access.</summary>
        public bool IsAllowAnonymous;
        /// <summary>Identifies the protected method.</summary>
        public string MethodName;
        /// <summary>Contains the method's authorization attributes.</summary>
        public IEnumerable<IAuthorizeData> AuthorizeData;
    }
}

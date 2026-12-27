using Microsoft.AspNetCore.Authorization;
using System;

namespace RIAPP.DataService.Core.Security
{
    /// <summary>Replaces inherited authorization requirements at the annotated level.</summary>
    [AttributeUsage(AttributeTargets.Method | AttributeTargets.Class, Inherited = false)]
    public class OverrideAuthorizeAttribute : AuthorizeAttribute, IOverrideAuthorize
    {
        /// <summary>Uses the default authorization policy as the override.</summary>
        public OverrideAuthorizeAttribute() : base()
        {
        }

        /// <summary>Selects a named policy as the override.</summary>
        /// <param name="policy">Name of the replacement policy.</param>
        public OverrideAuthorizeAttribute(string policy) : base(policy)
        {
        }
    }
}
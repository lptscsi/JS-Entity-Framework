using Microsoft.AspNetCore.Authorization;
using System;

namespace RIAPP.DataService.Core.Security
{
    /// <summary>Restricts access to callers holding a listed role.</summary>
    [AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true, Inherited = true)]
    public class AuthorizeRolesAttribute : AuthorizeAttribute
    {
        /// <summary>Builds a role requirement for the specified roles.</summary>
        /// <param name="roles">Roles permitted to execute the operation.</param>
        public AuthorizeRolesAttribute(params string[] roles) : base()
        {
            Roles = string.Join(",", roles);
        }
    }
}

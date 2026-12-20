using System;
using System.Security.Claims;

namespace RIAPP.DataService.Core.Security
{
    /// <summary>Obtains the current principal from the configured factory.</summary>
    /// <param name="userFactory">Resolves the principal for this service scope.</param>
    public class UserProvider(Func<ClaimsPrincipal> userFactory) : IUserProvider
    {
        private readonly Lazy<ClaimsPrincipal> _user = new Lazy<ClaimsPrincipal>(userFactory, true);

        /// <inheritdoc/>
        public ClaimsPrincipal User => _user.Value;
    }
}

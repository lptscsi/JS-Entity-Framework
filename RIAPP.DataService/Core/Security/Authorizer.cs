using Microsoft.AspNetCore.Authorization;
using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Resources;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core.Security
{
    /// <summary>Checks service, manager and method policies for the current principal.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public class Authorizer<TService> : IAuthorizer<TService>
        where TService : BaseDomainService
    {
        private const string ANONYMOUS_USER = "ANONYMOUS_USER";
        private readonly IUserProvider _userProvider;

        private readonly Lazy<IEnumerable<IAuthorizeData>> _serviceAuthorization;

        /// <summary>Binds the service to its policy evaluator and user provider.</summary>
        /// <param name="service">Domain service handling the request.</param>
        /// <param name="policyProvider">Resolver for named authorization policies.</param>
        /// <param name="authorizationService">Evaluator for the combined policy.</param>
        /// <param name="userProvider">Source of the current principal.</param>
        public Authorizer(TService service, IAuthorizationPolicyProvider policyProvider, IAuthorizationService authorizationService, IUserProvider userProvider)
        {
            ServiceType = service.GetType();
            PolicyProvider = policyProvider ?? throw new ArgumentNullException(nameof(policyProvider));
            AuthorizationService = authorizationService ?? throw new ArgumentNullException(nameof(authorizationService));
            _userProvider = userProvider ?? throw new ArgumentNullException(nameof(userProvider), ErrorStrings.ERR_NO_USER);
            _serviceAuthorization = new Lazy<IEnumerable<IAuthorizeData>>(() => ServiceType.GetTypeAuthorization(), true);
        }

        /// <summary>Resolves named authorization policies.</summary>
        public IAuthorizationPolicyProvider PolicyProvider { get; }

        /// <summary>Evaluates combined policies against the current principal.</summary>
        public IAuthorizationService AuthorizationService { get; }

        /// <inheritdoc/>
        public ClaimsPrincipal User => _userProvider.User;

        /// <inheritdoc/>
        public Type ServiceType { get; }

        /// <inheritdoc/>
        public async Task CheckUserRightsToExecute(IEnumerable<MethodInfoData> methods)
        {
            AuthorizationTree authorizationTree = GetServiceAuthorization().GetAuthorizationTree(methods);

            if (!await CheckAccess(authorizationTree))
            {
                string user = User == null || User.Identity == null || !User.Identity.IsAuthenticated
                    ? ANONYMOUS_USER
                    : User.Identity.Name;
                throw new AccessDeniedException(string.Format(ErrorStrings.ERR_USER_ACCESS_DENIED, user));
            }
        }

        /// <inheritdoc/>
        public Task<bool> CanAccessMethod(MethodInfoData method)
        {
            AuthorizationTree authorizationTree = GetServiceAuthorization().GetAuthorizationTree(new[] { method });
            return CheckAccess(authorizationTree);
        }

        /// <inheritdoc/>
        public async Task CheckUserRightsToExecute(MethodInfoData method)
        {
            if (!await CanAccessMethod(method))
            {
                string user = User == null || User.Identity == null || !User.Identity.IsAuthenticated
                    ? ANONYMOUS_USER
                    : User.Identity.Name;
                throw new AccessDeniedException(string.Format(ErrorStrings.ERR_USER_ACCESS_DENIED, user));
            }
        }

        #region Private methods

        /// <summary>Combines authorization requirements and evaluates the resulting policy.</summary>
        /// <param name="authorizeData">Authorization requirements to combine.</param>
        /// <returns>True when the requirements are satisfied.</returns>
        private async Task<bool> CheckAccessCore(IEnumerable<IAuthorizeData> authorizeData)
        {
            if (User == null)
            {
                return false;
            }

            if (authorizeData == null || !authorizeData.Any())
            {
                return true;
            }

            if (!User.Identity.IsAuthenticated && authorizeData.Any())
            {
                return false;
            }

            AuthorizationPolicy policy = await AuthorizationPolicy.CombineAsync(PolicyProvider, authorizeData);
            AuthorizationResult result = await AuthorizationService.AuthorizeAsync(User, policy);
            return result.Succeeded;
        }

        /// <summary>Reads the lazily cached authorization requirements for the domain service.</summary>
        /// <returns>Authorization metadata for the service.</returns>
        private IEnumerable<IAuthorizeData> GetServiceAuthorization()
        {
            return _serviceAuthorization.Value;
        }

        /// <summary>Evaluates method overrides and anonymous access with inherited permissions.</summary>
        /// <param name="allowServiceAccess">Result of the enclosing service check.</param>
        /// <param name="methodAuthorizations">Requirements attached to individual handlers.</param>
        /// <returns>True when method access is granted.</returns>
        private async Task<bool> CheckMethodAccess(bool allowServiceAccess, IEnumerable<MethodAuthorization> methodAuthorizations)
        {
            bool result = true;

            foreach (MethodAuthorization methodAuthorization in methodAuthorizations)
            {
                if (methodAuthorization.IsAllowAnonymous)
                {
                    continue;
                }

                if (User == null)
                {
                    result = false;
                    break;
                }

                // if the method does not override authorization for the service
                if (!methodAuthorization.IsOverride && !allowServiceAccess)
                {
                    // first check authorization at the service level
                    result = false;
                    break;
                }

                // check authorization for the method
                if (!await CheckAccessCore(methodAuthorization.AuthorizeData))
                {
                    result = false;
                    break;
                }
            }

            return result;
        }

        /// <summary>Evaluates manager requirements before the associated methods.</summary>
        /// <param name="allowServiceAccess">Result of the enclosing service check.</param>
        /// <param name="ownerAuthorization">Requirements attached to the declaring manager.</param>
        /// <returns>True when the group is accessible.</returns>
        private async Task<bool> CheckOwnerAccess(bool allowServiceAccess, DataManagerAuthorization ownerAuthorization)
        {
            if (ownerAuthorization.IsAllowAnonymous)
            {
                return true;
            }

            if (User == null)
            {
                return false;
            }

            // if it does not ovveride authorization for the service
            if (!ownerAuthorization.IsOverride && !allowServiceAccess)
            {
                return false;
            }

            // check authorization for the owner
            if (!await CheckAccessCore(ownerAuthorization.AuthorizeData))
            {
                return false;
            }

            return true;
        }

        /// <summary>Checks the combined requirements for the operation.</summary>
        /// <param name="authorizationTree">Combined service, manager and method policies.</param>
        /// <returns>True when execution is permitted.</returns>
        private async Task<bool> CheckAccess(AuthorizationTree authorizationTree)
        {
            bool result = true;
            // check authorization at the service level
            bool allowServiceAccess = await CheckAccessCore(authorizationTree.DataServiceAuthorization);

            if (authorizationTree.MethodsAuthorization.Any())
            {
                result = await CheckMethodAccess(allowServiceAccess, authorizationTree.MethodsAuthorization);

                if (!result)
                {
                    return result;
                }
            }
            else if (!authorizationTree.DataManagersAuthorization.Any())
            {
                return allowServiceAccess;
            }

            foreach (DataManagerAuthorization ownerAuthorization in authorizationTree.DataManagersAuthorization)
            {
                bool allowOwnerAccess = await CheckOwnerAccess(allowServiceAccess, ownerAuthorization);
                result = await CheckMethodAccess(allowOwnerAccess, ownerAuthorization.MethodsAuthorization);

                if (!result)
                {
                    break;
                }
            }

            return result;
        }

        #endregion
    }
}
using System.Linq.Dynamic.Core.CustomTypeProviders;

namespace Microsoft.EntityFrameworkCore.DynamicLinq
{
    /// <summary>Exposes provider-translated SQL pattern matching to dynamic queries.</summary>
    [DynamicLinqType]
    public static class DynamicFunctions
    {
        /// <summary>Evaluates a SQL LIKE predicate in a provider query.</summary>
        /// <param name="matchExpression">Text expression to compare on the database server.</param>
        /// <param name="pattern">SQL LIKE pattern with provider-specific wildcard semantics.</param>
        /// <returns>Whether the expression matches the pattern under the database collation.</returns>
        /// <exception cref="System.InvalidOperationException">The predicate is evaluated in memory instead of being translated by the database provider.</exception>
        public static bool Like(string matchExpression, string pattern)
        {
            return EF.Functions.Like(matchExpression, pattern);
        }

        /// <summary>Evaluates a SQL LIKE predicate with an explicit escape character.</summary>
        /// <param name="matchExpression">Text expression to compare on the database server.</param>
        /// <param name="pattern">SQL LIKE pattern with provider-specific wildcard semantics.</param>
        /// <param name="escapeCharacter">Character used to escape pattern wildcards.</param>
        /// <returns>Whether the expression matches the escaped pattern under the database collation.</returns>
        /// <exception cref="System.InvalidOperationException">The predicate is evaluated in memory instead of being translated by the database provider.</exception>
        public static bool Like(string matchExpression, string pattern, string escapeCharacter)
        {
            return EF.Functions.Like(matchExpression, pattern, escapeCharacter);
        }
    }
}

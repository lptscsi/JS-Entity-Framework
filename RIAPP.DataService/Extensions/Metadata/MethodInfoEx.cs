using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using System;
using System.Collections.Generic;
using System.Linq;

namespace RIAPP.DataService.Core.Metadata
{
    /// <summary>Selects service operations from reflected method descriptors.</summary>
    public static class MethodInfoEx
    {
        /// <summary>Filters discovered methods by operation kind.</summary>
        /// <param name="allList">Candidate service methods.</param>
        /// <param name="methodTypes">Operation kinds to include.</param>
        /// <returns>The matching reflected methods.</returns>
        public static IEnumerable<MethodInfoData> GetMethods(this IEnumerable<MethodInfoData> allList, MethodType methodTypes)
        {
            return allList.Where(info => (info.MethodType & methodTypes) == info.MethodType);
        }

        /// <summary>Converts selected methods into client signatures.</summary>
        /// <param name="allList">Candidate service methods.</param>
        /// <param name="valueConverter">Converter used to map scalar types.</param>
        /// <param name="methodTypes">Operation kinds to include.</param>
        /// <returns>The method descriptors with converted parameter types.</returns>
        public static MethodsList GetSvcMethods(this IEnumerable<MethodInfoData> allList, IValueConverter valueConverter, MethodType methodTypes)
        {
            MethodInfoData[] queryAndInvokes = [.. allList.GetMethods(methodTypes)];
            MethodsList methodList = [];

            Array.ForEach(queryAndInvokes, info =>
            {
                MethodDescription methodDescription = MethodDescription.FromMethodInfo(info, valueConverter);
                methodList.Add(methodDescription);
            });

            return methodList;
        }
    }
}
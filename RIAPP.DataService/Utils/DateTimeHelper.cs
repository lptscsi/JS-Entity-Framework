using RIAPP.DataService.Core.Types;
using System;
using System.Globalization;

namespace RIAPP.DataService.Utils
{
    /// <summary>Converts service date and time values using the configured zone policy.</summary>
    public static class DateTimeHelper
    {
        /// <summary>Computes the adjustment from local time to UTC at the reference date.</summary>
        /// <returns>UTC minus local time, in minutes.</returns>
        public static int GetTimezoneOffset()
        {
            DateTime uval = DATEZERO.ToUniversalTime();
            TimeSpan tspn = uval - DATEZERO;
            return (int)tspn.TotalMinutes;
        }

        /// <summary>Parses a wire timestamp with the specified conversion policy.</summary>
        /// <param name="val">Serialized input value.</param>
        /// <param name="dateConversion">Policy for converting dates across time zones.</param>
        /// <returns>The resulting date and time.</returns>
        public static DateTime ParseDateTime(string val, DateConversion dateConversion)
        {
            DateTime dt = DateTime.ParseExact(val, "yyyy-MM-ddTHH:mm:ss.fffZ", CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind);
            if (dateConversion == DateConversion.UtcToClientLocal)
            {
                return DateTime.SpecifyKind(dt, DateTimeKind.Utc);
            }
            else
            {
                DateTime d = DateTime.SpecifyKind(dt, DateTimeKind.Utc);
                return d.ToLocalTime();
            }
        }

        /// <summary>Formats a timestamp for the service wire protocol.</summary>
        /// <param name="dt">Date and time to convert.</param>
        /// <param name="dateConversion">Policy for converting dates across time zones.</param>
        /// <returns>The timestamp with millisecond precision.</returns>
        public static string DateToString(DateTime dt, DateConversion dateConversion)
        {
            if (dateConversion == DateConversion.UtcToClientLocal)
            {
                DateTime d = DateTime.SpecifyKind(dt, DateTimeKind.Utc);
                return d.ToString("yyyy-MM-ddTHH:mm:ss.fffZ", CultureInfo.InvariantCulture);
            }
            else
            {
                DateTime d = DateTime.SpecifyKind(dt, DateTimeKind.Local);
                return d.ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ", CultureInfo.InvariantCulture);
            }
        }

        /// <summary>Combines a time interval with the reference date for serialization.</summary>
        /// <param name="time">Time interval to format.</param>
        /// <param name="dateConversion">Policy for converting dates across time zones.</param>
        /// <returns>The formatted timestamp.</returns>
        public static string TimeToString(TimeSpan time, DateConversion dateConversion)
        {
            return DateToString(DateTimeHelper.DATEZERO + time, dateConversion);
        }

        /// <summary>Formats the clock component of an offset value under the requested conversion policy.</summary>
        /// <param name="dtoff">Timestamp including its UTC offset.</param>
        /// <param name="dateConversion">Policy for converting dates across time zones.</param>
        /// <returns>The serialized timestamp.</returns>
        public static string DateOffsetToString(DateTimeOffset dtoff, DateConversion dateConversion)
        {
            return DateToString(dtoff.DateTime, dateConversion);
        }


        /// <summary>Defines 1 January 1900 as the reference date for time-only values.</summary>
        public static readonly DateTime DATEZERO = new(1900, 1, 1);
    }
}
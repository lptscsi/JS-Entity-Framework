namespace RIAPP.DataService.Core.Types
{
   /// <summary>
   /// Информация об ошибке
   /// </summary>
   /// <param name="message"></param>
   /// <param name="name"></param>
    public class ErrorInfo(string message, string name)
    {
        /// <summary>
        /// Конструктор
        /// </summary>
        public ErrorInfo() :
            this(null, null)
        {
        }

        /// <summary>
        /// Сообщение
        /// </summary>
        public string message { get; set; } = message;

        /// <summary>
        /// Имя
        /// </summary>
        public string name { get; set; } = name;
    }
}
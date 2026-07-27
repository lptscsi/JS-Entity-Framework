import { Subject, Observable } from 'rxjs';

// Интерфейс для отслеживания изменений
export interface EntityChangeEvent {
    path: string;
    value: any;
}

export class BaseEntity {
    [key: string]: any;

    // Поток событий изменений для Angular компонентов и сервисов
    private _changes$ = new Subject<EntityChangeEvent>();
    public changes$: Observable<EntityChangeEvent> = this._changes$.asObservable();

    /**
     * Динамическое создание глубокого комплексного свойства
     */
    public createComplexProperty(propertyName: string, initialValue: object): void {
        this[propertyName] = this.createDeepProxy(initialValue, propertyName);
    }

    /**
     * Рекурсивная фабрика Proxy
     */
    private createDeepProxy(target: any, basePath: string): any {
        const self = this;

        return new Proxy(target, {
            get(target, prop, receiver) {
                const value = Reflect.get(target, prop, receiver);

                // Если это объект и не null, оборачиваем его в Proxy рекурсивно
                if (typeof value === 'object' && value !== null) {
                    const currentPath = `${basePath}.${String(prop)}`;
                    return self.createDeepProxy(value, currentPath);
                }

                return value;
            },

            set(target, prop, value, receiver) {
                const stringProp = String(prop);
                const currentPath = `${basePath}.${stringProp}`;
                const oldValue = Reflect.get(target, prop, receiver);

                // Если значение не изменилось, ничего не делаем
                if (oldValue === value) return true;

                const success = Reflect.set(target, prop, value, receiver);

                if (success) {
                    // 1. Логируем для отладки
                    console.log(`[Changed]: ${currentPath} =`, value);

                    // 2. Уведомляем Angular через RxJS Subject
                    self._changes$.next({ path: currentPath, value });
                }
                return success;
            }
        });
    }

    /**
     * Установка значения по строковому пути
     */
    public setValue(path: string, value: any): void {
        const parts = path.split('.');
        let current = this as any;

        for (let i = 0; i < parts.length - 1; i++) {
            const part = parts[i];
            if (!current[part] || typeof current[part] !== 'object') {
                // Если пути не существует, динамически создаем объект
                current[part] = {};
            }
            current = current[part];
        }

        const lastKey = parts[parts.length - 1];
        current[lastKey] = value;
    }

    /**
     * Получение значения по строковому пути
     */
    public getValue(path: string): any {
        return path.split('.').reduce((acc, part) => acc?.[part], this);
    }
}

/**************************example******************************/
/*
let customer = new BaseEntity();

customer.setValue('name', 'Иван Петров');

// Инициализируем глубокое комплексное свойство address
customer.createComplexProperty('address', {
    location: {
        street: 'Первомайская',
        house: '10'
    }
});

// Подписываемся на изменения, чтобы принудительно обновлять UI в OnPush
let sub = customer.changes$.subscribe(event => {
    console.log('Angular поймал изменение:', event);
    //this.cdr.markForCheck(); // Гарантирует перерисовку шаблона Angular
});

// Вариант 1: Изменение через метод главной сущности
function updateAddressViaMethod() {
    customer.setValue('address.location.street', 'Улица Ленина');
}

// Вариант 2: Прямое изменение вложенного свойства (Proxy все равно всё перехватит!)
function updateAddressDirectly() {
    if (customer['address']?.location) {
        customer['address'].location.house = '42/1';
    }
}

function ngOnDestroy() {
    sub.unsubscribe();
}
*/
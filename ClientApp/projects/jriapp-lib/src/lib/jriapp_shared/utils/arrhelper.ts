/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { IIndexer } from "../int";
import { CoreUtils } from "./coreutils";

const { toArray, Indexer } = CoreUtils;

/** Indexed sequence that can be copied without an array iterator. */
export interface IArrayLikeList<T> {
    /** Number of accessible positions. */
    length: number;
    /** Element at a zero-based position. */
    [index: number]: T;
}

/** ArrayHelper copies, indexes and updates arrays used by the framework. */
export class ArrayHelper {
    /** Creates a new array containing the same elements. */
    public static clone<T>(arr: T[]): T[] {
        if (arr.length === 1) {
            return [arr[0]];
        } else {
            return Array.apply(null, arr) as T[];
        }
    }

    /** Copies the indexed elements into an array of the requested subtype. No runtime type check is performed. */
    public static fromList<T extends U, U>(list: IArrayLikeList<U>): T[];
    /** Copies an untyped sequence and treats each entry as the requested type. */
    public static fromList<T>(list: IArrayLikeList<any>): T[];
    /** Copies each indexed element while preserving the list's element type. */
    public static fromList<T>(list: IArrayLikeList<T>): T[];
    /** Copies indexed entries into a new array. */
    public static fromList(list: IArrayLikeList<any>): any[] {
        if (!list)
            return [];
        return [].slice.call(list);
    }
    /** Combines the supplied arrays into a single sequence. */
    public static merge<T>(arrays: Array<Array<T>>): Array<T> {
        if (!arrays)
            return [];
        return [].concat.apply([], arrays as any);
    }

    /** Returns the distinct strings from the input. */
    public static distinct(arr: string[]): string[];
    /** Returns the distinct numeric values from the input. */
    public static distinct(arr: number[]): number[];
    /** Removes duplicate entries from the result. */
    public static distinct(arr: any[]): any[] {
        if (!arr)
            return [];
        const map = Indexer(), len = arr.length;
        for (let i = 0; i < len; i += 1) {
            map["" + arr[i]] = arr[i];
        }
        return toArray(map);
    }
    /** Indexes the objects by the string returned by the key selector. */
    public static toMap<T extends object>(arr: T[], key: (obj: T) => string): IIndexer<T> {
        const map = Indexer();
        if (!arr)
            return map;
        const len = arr.length;
        for (let i = 0; i < len; i += 1) {
            map[key(arr[i])] = arr[i];
        }
        return map;
    }
    /** Removes the first matching entry and returns its former index, or -1 if absent. */
    public static remove(array: any[], obj: any): number {
        const i = array.indexOf(obj);
        if (i > -1) {
            array.splice(i, 1);
        }
        return i;
    }
    /** Removes the entry at the specified position and reports whether it succeeded. */
    public static removeIndex(array: any[], index: number): boolean {
        const isOk = index > -1 && array.length > index;
        array.splice(index, 1);
        return isOk;
    }
    /** Places the supplied item at a position in the existing array. */
    public static insert(array: any[], obj: any, pos: number): void {
        array.splice(pos, 0, obj);
    }
}

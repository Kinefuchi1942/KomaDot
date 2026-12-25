import { useState } from 'react';

/** 見本の並びで変える設定 */
interface Varied {
  coarseness: number;
  colors: number;
  method: 'dominant' | 'average';
}

export interface VariantItem<S> {
  name: string;
  text: string;
  settings: S;
}

export const variedOf = <S extends Varied>({ coarseness, colors, method }: S): Pick<S, 'coarseness' | 'colors' | 'method'> =>
  ({ coarseness, colors, method });

export const isSame = (a: Varied, b: Varied) =>
  a.coarseness === b.coarseness && a.colors === b.colors && a.method === b.method;

/**
 * 見本を並べる元にする設定。並んでいる見本を選んでも変えず、並びを保つ。
 * 並びにない設定になったときだけ、その設定に置き換える
 */
export function useVariantBase<S extends Varied>(current: S, variantsOf: (base: S) => VariantItem<S>[]): S {
  const [base, setBase] = useState(current);
  if (variantsOf(base).some((v) => isSame(v.settings, current))) return base;
  setBase(current);
  return current;
}

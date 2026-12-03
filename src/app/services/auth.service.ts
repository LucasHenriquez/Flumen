import { DOCUMENT, inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface PerfilUsuario {
  id?: string;
  _id?: string;
  nombre: string;
  correo: string;
  ocupacion: string;
  asociacion?: string;
}

interface RespuestaSesion {
  token: string;
  usuario: PerfilUsuario;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly apiUrl = '/api/auth';
  private readonly document = inject(DOCUMENT);

  constructor(private http: HttpClient) {}

  register(data: Omit<PerfilUsuario, 'id'> & { password: string }): Observable<RespuestaSesion> {
    return this.http.post<RespuestaSesion>(`${this.apiUrl}/register`, data);
  }

  login(credentials: { correo: string; password: string }): Observable<RespuestaSesion> {
    return this.http.post<RespuestaSesion>(`${this.apiUrl}/login`, credentials);
  }

  guardarSesion(token: string, usuario: PerfilUsuario): boolean {
    try {
      const storage = this.document.defaultView?.localStorage;
      if (!storage) return false;
      storage.setItem('flumen_user', JSON.stringify(usuario));
      storage.setItem('flumen_token', token);
      return true;
    } catch {
      return false;
    }
  }

  guardarPerfilLocal(usuario: PerfilUsuario): void {
    this.document.defaultView?.localStorage.setItem('flumen_user', JSON.stringify(usuario));
  }

  obtenerPerfilLocal(): PerfilUsuario | null {
    try {
      const perfil = JSON.parse(this.document.defaultView?.localStorage.getItem('flumen_user') ?? 'null');
      return perfil && typeof perfil.nombre === 'string' && typeof perfil.correo === 'string' ? perfil : null;
    } catch {
      return null;
    }
  }

  cerrarSesion(): void {
    const storage = this.document.defaultView?.localStorage;
    storage?.removeItem('flumen_token');
    storage?.removeItem('flumen_user');
  }

  estaAutenticado(): boolean {
    return this.obtenerToken() !== null;
  }

  obtenerToken(): string | null {
    try {
      return this.document.defaultView?.localStorage.getItem('flumen_token') ?? null;
    } catch {
      return null;
    }
  }
}

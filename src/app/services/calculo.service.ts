import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AuthService } from './auth.service';

export interface CalculoResponse {
  success: boolean;
  data?: any;
  message?: string;
}

@Injectable({
  providedIn: 'root'
})
export class CalculoService {
  private readonly apiUrl = '/api/calculos';

  constructor(private http: HttpClient, private authService: AuthService) {}

  private getHeaders(): HttpHeaders {
    const token = this.authService.obtenerToken();
    return token ? new HttpHeaders({ Authorization: `Bearer ${token}` }) : new HttpHeaders();
  }

  guardarCalculo(data: any): Observable<CalculoResponse> {
    return this.http.post<CalculoResponse>(this.apiUrl, data, { headers: this.getHeaders() });
  }

  obtenerHistorial(): Observable<CalculoResponse> {
    return this.http.get<CalculoResponse>(this.apiUrl, { headers: this.getHeaders() });
  }

  eliminarCalculo(id: string): Observable<CalculoResponse> {
    return this.http.delete<CalculoResponse>(`${this.apiUrl}/${id}`, { headers: this.getHeaders() });
  }
}

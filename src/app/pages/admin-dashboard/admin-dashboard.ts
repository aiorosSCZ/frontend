import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { API_URL } from '../../config/api.config';

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './admin-dashboard.html',
  styleUrl: './admin-dashboard.css'
})
export class AdminDashboard implements OnInit {
  adminName: string = 'Administrador';
  currentTab: string = 'dashboard';
  stats: any = {
    clientes: 0,
    talleres: 0,
    incidentes: 0,
    especialidades: 0,
    total_recaudado: 0.0,
    ganancia_plataforma: 0.0
  };
  talleres: any[] = [];
  clientes: any[] = [];
  incidentes: any[] = [];
  historialAcciones: any[] = [];

  backups: any[] = [];

  get talleresPendientes() {
    return this.talleres.filter(t => t.estado_aprobacion === 'Pendiente').length;
  }

  get talleresAprobados() {
    return this.talleres.filter(t => t.estado_aprobacion === 'Aprobado').length;
  }

  constructor(private router: Router, private cdr: ChangeDetectorRef) { }

  ngOnInit() {
    const token = localStorage.getItem('admin_token');
    if (!token) {
      this.router.navigate(['/admin-login']);
      return;
    }
    this.adminName = localStorage.getItem('admin_name') || 'SuperAdmin';
    this.loadMetrics();
    this.loadBitacora();
  }

  changeTab(tab: string) {
    this.currentTab = tab;
    this.cdr.detectChanges();
    
    // Si volvemos al dashboard, debemos recrear el canvas y el div del mapa
    // ya que Angular los destruyó al cambiar de pestaña
    if (tab === 'dashboard') {
      setTimeout(() => {
        if (this.mapInstance) {
          this.mapInstance.remove();
          this.mapInstance = null;
        }
        if (this.chartInstance) {
          this.chartInstance.destroy();
          this.chartInstance = null;
        }
        if (this.evolutionChartInstance) {
          this.evolutionChartInstance.destroy();
          this.evolutionChartInstance = null;
        }
        this.renderChart();
      }, 50);
    } else if (tab === 'backups') {
      this.loadBackups();
    }
  }

  async generarBackupManual() {
    try {
      const token = localStorage.getItem('admin_token');
      const response = await fetch(`${API_URL}/admin/backups/manual`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (response.ok) {
        const blob = await response.blob();
        const disposition = response.headers.get('content-disposition');
        let filename = 'backup_manual.sql';
        if (disposition && disposition.indexOf('attachment') !== -1) {
          const filenameRegex = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/;
          const matches = filenameRegex.exec(disposition);
          if (matches != null && matches[1]) { 
            filename = matches[1].replace(/['"]/g, '');
          }
        }
        
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        a.remove();
        
        alert('✅ Copia de seguridad generada y descargada.');
        this.loadBackups();
      } else {
        alert('❌ Error al generar el backup manual.');
      }
    } catch (e) {
      console.error(e);
      alert('❌ Error de conexión al generar backup.');
    }
  }

  async loadBackups() {
    try {
      const token = localStorage.getItem('admin_token');
      const response = await fetch(`${API_URL}/admin/backups/historial`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (response.ok) {
        this.backups = await response.json();
        this.cdr.detectChanges();
      }
    } catch (e) {
      console.error('Error cargando historial de backups:', e);
    }
  }

  async descargarBackup(filename: string) {
    try {
      const token = localStorage.getItem('admin_token');
      const response = await fetch(`${API_URL}/admin/backups/descargar/${filename}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        a.remove();
      } else {
        alert('❌ Error al descargar el backup.');
      }
    } catch (e) {
      console.error(e);
      alert('❌ Error de conexión al descargar.');
    }
  }


  kpiData: any = {
    avg_asignacion_minutos: 0,
    avg_llegada_minutos: 0,
    incidentes_por_tipo: [],
    talleres_eficientes: [],
    casos_cancelados: 0,
    sla_cumplimiento_pct: 100,
    heatmap: [],
    incidentes_por_fecha: []
  };
  
  chartInstance: any = null;
  evolutionChartInstance: any = null;
  
  filterType: string = 'historico';
  filterValue: string = '';
  selectedTaller: string = '';

  async onFilterChange() {
    // Si seleccionan historico limpiamos el valor, o si cambian de tipo
    if (this.filterType === 'historico') this.filterValue = '';
    await this.loadMetrics();
  }

  async loadMetrics() {
    try {
      const token = localStorage.getItem('admin_token');
      let url = `${API_URL}/admin/metrics?filter_type=${this.filterType}&filter_value=${this.filterValue}`;
      if (this.selectedTaller) url += `&taller_id=${this.selectedTaller}`;
      
      const response = await fetch(url, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (response.ok) {
        const data = await response.json();
        this.stats = data.stats;
        this.talleres = data.talleres;
        this.clientes = data.clientes;
        this.incidentes = data.incidentes;
        
        await this.loadKpis(); // Load new KPIs
        this.cdr.detectChanges();
      }
    } catch (e) {
      console.error('Error cargando métricas maestras:', e);
    }
  }

  async loadKpis() {
    try {
      const token = localStorage.getItem('admin_token');
      let url = `${API_URL}/admin/kpis?filter_type=${this.filterType}&filter_value=${this.filterValue}`;
      if (this.selectedTaller) url += `&taller_id=${this.selectedTaller}`;
      
      const response = await fetch(url, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (response.ok) {
        this.kpiData = await response.json();
        this.renderChart();
      }
    } catch (e) {
      console.error('Error cargando KPIs:', e);
    }
  }

  renderChart() {
    import('chart.js/auto').then((ChartModule) => {
      const Chart = ChartModule.default || ChartModule.Chart;
      const canvas = document.getElementById('incidentsPieChart') as HTMLCanvasElement;
      if (!canvas) return;
      
      if (this.chartInstance) {
        this.chartInstance.destroy();
      }

      const labels = this.kpiData.incidentes_por_tipo.map((i: any) => i.tipo);
      const data = this.kpiData.incidentes_por_tipo.map((i: any) => i.count);

      this.chartInstance = new Chart(canvas, {
        type: 'pie',
        data: {
          labels: labels.length > 0 ? labels : ['Sin Datos'],
          datasets: [{
            data: data.length > 0 ? data : [1],
            backgroundColor: ['#EF4444', '#3B82F6', '#8B5CF6', '#F59E0B', '#10B981'],
            borderWidth: 0
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { color: '#94A3B8' } }
          }
        }
      });
      
      this.renderEvolutionChart(Chart);
    });

    this.renderMap();
  }

  renderEvolutionChart(ChartClass: any) {
    const canvas = document.getElementById('evolutionChart') as HTMLCanvasElement;
    if (!canvas) return;
    
    if (this.evolutionChartInstance) {
      this.evolutionChartInstance.destroy();
    }

    const arr = this.kpiData.incidentes_por_fecha || [];
    const labels = arr.map((i: any) => i.fecha);
    const data = arr.map((i: any) => i.count);

    this.evolutionChartInstance = new ChartClass(canvas, {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [{
          label: 'Incidentes',
          data: data,
          backgroundColor: '#3B82F6',
          borderRadius: 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { beginAtZero: true, grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { stepSize: 1 } },
          x: { grid: { display: false } }
        },
        plugins: {
          legend: { display: false }
        }
      }
    });
  }

  mapInstance: any = null;

  renderMap() {
    import('leaflet').then((L) => {
      const mapElement = document.getElementById('incidentsMap');
      if (!mapElement) return;

      if (!this.mapInstance) {
        // Centro en Santa Cruz de la Sierra por defecto
        this.mapInstance = L.map('incidentsMap').setView([-17.7833, -63.1821], 13);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors'
        }).addTo(this.mapInstance);
      }

      // Limpiar marcadores/heatmaps anteriores
      this.mapInstance.eachLayer((layer: any) => {
        if (layer instanceof L.CircleMarker || (layer as any)._heat) {
          this.mapInstance.removeLayer(layer);
        }
      });

      // Crear marcadores interactivos
      const zonas = this.kpiData.heatmap || [];
      if (zonas.length > 0) {
        let latSum = 0, lngSum = 0;
        
        zonas.forEach((z: any) => {
          // Determinar color según estado (opcional, pero ayuda)
          let markerColor = "#EF4444"; // Rojo (Pendiente/Peligro)
          if (z.estado === 'Finalizado') markerColor = "#10B981"; // Verde
          if (z.estado === 'En Progreso') markerColor = "#F59E0B"; // Naranja

          const marker = L.circleMarker([z.lat, z.lng], {
            radius: 7, // Tamaño pequeño y preciso
            fillColor: markerColor,
            color: "#FFFFFF",
            weight: 1.5,
            opacity: 1,
            fillOpacity: 0.9 // Muy sólido para que resalte
          }).addTo(this.mapInstance);

          // Tooltip interactivo con los detalles del incidente
          const tooltipContent = `
            <div style="font-family: 'Inter', sans-serif; min-width: 150px;">
              <div style="font-weight: 800; color: #1E293B; border-bottom: 1px solid #E2E8F0; padding-bottom: 4px; margin-bottom: 6px;">
                🚨 Incidente #${z.id || '?'}
              </div>
              <div style="font-size: 13px; color: #475569; margin-bottom: 3px;">
                <strong>Falla:</strong> ${z.tipo || 'Desconocida'}
              </div>
              <div style="font-size: 13px; color: #475569;">
                <strong>Estado:</strong> ${z.estado || 'No definido'}
              </div>
            </div>
          `;
          
          marker.bindTooltip(tooltipContent, {
            direction: 'top',
            offset: [0, -5],
            opacity: 0.95
          });

          latSum += z.lat;
          lngSum += z.lng;
        });
        
        // Centrar mapa en el promedio de los incidentes
        this.mapInstance.setView([latSum / zonas.length, lngSum / zonas.length], 13);
      }

      // Asegurar que el mapa calcule su tamaño correctamente
      setTimeout(() => {
        if (this.mapInstance) {
          this.mapInstance.invalidateSize();
        }
      }, 100);
    });
  }

  procesandoId: number | null = null;

  async loadBitacora() {
    try {
      const token = localStorage.getItem('admin_token');
      const response = await fetch(`${API_URL}/admin/bitacora`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (response.ok) {
        this.historialAcciones = await response.json();
      }
    } catch (e) {
      console.error('Error cargando bitácora:', e);
    }
  }

  async aprobarTaller(id: number) {
    if (this.procesandoId) return;
    this.procesandoId = id;
    const adminId = localStorage.getItem('admin_id') || '';
    const token = localStorage.getItem('admin_token');
    try {
      const response = await fetch(`${API_URL}/admin/talleres/${id}/aprobar?admin_id=${adminId}`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (response.ok) {
        alert('✅ ¡Taller aprobado exitosamente!');
        this.loadMetrics();
        this.loadBitacora();
      }
    } catch (e) {
      console.error('Error aprobando taller:', e);
      alert('❌ Error al aprobar taller.');
    } finally {
      this.procesandoId = null;
      this.cdr.detectChanges();
    }
  }

  async rechazarTaller(id: number) {
    if (this.procesandoId) return;
    this.procesandoId = id;
    const adminId = localStorage.getItem('admin_id') || '';
    const token = localStorage.getItem('admin_token');
    try {
      const response = await fetch(`${API_URL}/admin/talleres/${id}/rechazar?admin_id=${adminId}`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (response.ok) {
        alert('✅ ¡Solicitud de taller rechazada!');
        this.loadMetrics();
        this.loadBitacora();
      }
    } catch (e) {
      console.error('Error rechazando taller:', e);
      alert('❌ Error al rechazar taller.');
    } finally {
      this.procesandoId = null;
      this.cdr.detectChanges();
    }
  }

  cerrarSesion() {
    localStorage.removeItem('admin_token');
    localStorage.removeItem('admin_name');
    localStorage.removeItem('admin_id');
    this.router.navigate(['/admin-login']);
  }
}

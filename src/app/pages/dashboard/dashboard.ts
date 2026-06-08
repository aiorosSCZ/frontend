import { Component, OnInit, OnDestroy, AfterViewInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { WebsocketService } from '../../services/websocket.service';
import { OfflineDbService } from '../../services/offline-db.service';
import { API_URL, BASE_URL } from '../../config/api.config';

declare var google: any;

const darkMapStyle = [
  { elementType: 'geometry', stylers: [{ color: '#1e293b' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#1e293b' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#94a3b8' }] },
  {
    featureType: 'administrative.locality',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#cbd5e1' }]
  },
  {
    featureType: 'poi',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#cbd5e1' }]
  },
  {
    featureType: 'poi.park',
    elementType: 'geometry',
    stylers: [{ color: '#0f172a' }]
  },
  {
    featureType: 'poi.park',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#64748b' }]
  },
  {
    featureType: 'road',
    elementType: 'geometry',
    stylers: [{ color: '#334155' }]
  },
  {
    featureType: 'road',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#1e293b' }]
  },
  {
    featureType: 'road',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#94a3b8' }]
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry',
    stylers: [{ color: '#475569' }]
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#334155' }]
  },
  {
    featureType: 'road.highway',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#f8fafc' }]
  },
  {
    featureType: 'transit',
    elementType: 'geometry',
    stylers: [{ color: '#334155' }]
  },
  {
    featureType: 'transit.station',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#cbd5e1' }]
  },
  {
    featureType: 'water',
    elementType: 'geometry',
    stylers: [{ color: '#0f172a' }]
  },
  {
    featureType: 'water',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#475569' }]
  },
  {
    featureType: 'water',
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#0f172a' }]
  }
];

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class Dashboard implements OnInit, OnDestroy, AfterViewInit {

  isOnline: boolean = navigator.onLine;
  syncingOffline: boolean = false;

  private async authFetch(url: string, options: any = {}) {
    const token = localStorage.getItem('token_taller');
    const headers: any = { ...options.headers };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    if (!(options.body instanceof FormData) && !headers['Content-Type'] && options.method && options.method !== 'GET') {
      headers['Content-Type'] = 'application/json';
    }

    const method = options.method?.toUpperCase();
    const isWrite = method && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

    if (!this.isOnline && isWrite) {
      const uuidOffline = this.offlineDb.generateUuid();
      let payload = options.body;
      if (typeof payload === 'string') {
        try { payload = JSON.parse(payload); } catch(e) {}
      }
      
      if (payload && typeof payload === 'object' && !(payload instanceof FormData)) {
         payload.uuid_offline = uuidOffline;
         options.body = JSON.stringify(payload);
      }

      await this.offlineDb.addOfflineAction(url, options.method, payload, uuidOffline);
      return new Response(JSON.stringify({ detail: "Guardado en modo offline", uuid_offline: uuidOffline }), { status: 200, statusText: "OK" });
    }

    try {
      const res = await fetch(url, { ...options, headers });
      if (!res.ok) throw res;
      return res;
    } catch (e: any) {
      if ((e instanceof TypeError && e.message === 'Failed to fetch') && isWrite) {
        const uuidOffline = this.offlineDb.generateUuid();
        let payload = options.body;
        if (typeof payload === 'string') {
          try { payload = JSON.parse(payload); } catch(err) {}
        }
        
        if (payload && typeof payload === 'object' && !(payload instanceof FormData)) {
           payload.uuid_offline = uuidOffline;
        }

        await this.offlineDb.addOfflineAction(url, options.method, payload, uuidOffline);
        return new Response(JSON.stringify({ detail: "Guardado en modo offline", uuid_offline: uuidOffline }), { status: 200, statusText: "OK" });
      }
      throw e;
    }
  }

  currentTab: any = 'inicio';
  sidebarCollapsed = true; // Por defecto colapsado como en la imagen
  isDarkMode = true; // Forzar modo oscuro por defecto para estética premium

  toggleSidebar() {
    this.sidebarCollapsed = !this.sidebarCollapsed;
    localStorage.setItem('sidebar_collapsed', JSON.stringify(this.sidebarCollapsed));
    this.cdr.detectChanges();
  }

  toggleTheme() {
    this.isDarkMode = !this.isDarkMode;
    if (this.isDarkMode) {
      document.documentElement.setAttribute('data-theme', 'dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
      localStorage.setItem('theme', 'light');
    }
    if (this.map) {
      try {
        this.map.setOptions({
          styles: this.isDarkMode ? darkMapStyle : []
        });
      } catch (e) {
        console.error('Error actualizando estilo del mapa:', e);
      }
    }
    this.cdr.detectChanges();
  }
  tallerData = {
    id_taller: 1,
    razon_social: '',
    nit: '',
    direccion: '',
    estado_aprobacion: '',
    foto_nit_url: null as string | null,
    foto_local_url: null as string | null,
    ubicacion_base_latitud: null as number | null,
    ubicacion_base_longitud: null as number | null
  };
  get initials(): string {
    if (!this.tallerData.razon_social) return 'T';
    const words = this.tallerData.razon_social.trim().split(/\s+/);
    if (words.length === 1) return words[0].substring(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  }

  uploading = false;
  uploadSuccess = false;
  nitFile: File | null = null;
  localFile: File | null = null;

  stats = {
    incidentesActivos: 0,
    completadosHoy: 0,
    canceladosHoy: 0, // Nueva estadística agregada
    gananciasHoy: 0
  };

  es_24_7 = false;
  horario_apertura = '08:00';
  horario_cierre = '19:00';

  mecanicos: any[] = [];
  solicitudes: any[] = [];
  mostrarNotificaciones = false;
  tipoSonido = localStorage.getItem('tipo_sonido_notificacion') || 'telefono';
  trabajos: any[] = [];
  serviciosDisponibles: any[] = [];
  serviciosTodos: any[] = [];
  serviciosSeleccionados: number[] = [];
  serviciosAsociados: any[] = [];
  especialidadesDisponibles: any[] = [];
  tecnicoSeleccionadoParaEsp: any = null;
  tecnicoEspecialidades: any[] = [];
  editandoEspecialidades: boolean = false;

  nuevoMecanico = {
    nombres: '',
    apellidos: '',
    ci_tecnico: '',
    telefono_contacto: '',
    correo: '',
    password: ''
  };

  nuevoServicioId: any = null;
  nuevoServicioPrecio: number = 50.0;
  nuevoServicioTiempo: number = 30;

  perfilEdit = {
    telefono_taller: '',
    cuenta_bancaria: '',
    horario_apertura: '08:00:00',
    horario_cierre: '18:00:00'
  };

  creandoMecanico = false;
  mecanicoError = '';
  mecanicoSuccess = false;

  constructor(private wsService: WebsocketService, private router: Router, private cdr: ChangeDetectorRef, private offlineDb: OfflineDbService) { }

  map: any;
  technicianMarkers: any[] = [];
  incidentMarkers: any[] = [];

  ngAfterViewInit() {

    this.initMap();
    this.startDynamicPolling();
  }

  pollingInterval: any;

  startDynamicPolling() {
    this.pollingInterval = setInterval(() => {
      this.loadSolicitudes(); // <-- Se añade esto como fallback
      this.loadMecanicos();
      this.loadTrabajos();
    }, 10000);
  }


  initMap() {
    setTimeout(() => {
      const mapElement = document.getElementById('map');
      if (!mapElement) return;

      const defaultSantaCruz = { lat: -17.7833, lng: -63.1821 };
      const workshopCoords = {
        lat: this.tallerData.ubicacion_base_latitud || defaultSantaCruz.lat,
        lng: this.tallerData.ubicacion_base_longitud || defaultSantaCruz.lng
      };

      try {
        this.map = new google.maps.Map(mapElement, {
          center: workshopCoords,
          zoom: 13,
          styles: this.isDarkMode ? darkMapStyle : []
        });

        new google.maps.Marker({
          position: workshopCoords,
          map: this.map,
          title: this.tallerData.razon_social || 'Mi Taller',
          icon: 'http://maps.google.com/mapfiles/ms/icons/blue-dot.png'
        });
      } catch (e) {
        console.error('Error cargando Google Maps:', e);
      }
    }, 1000);
  }

  async ngOnInit() {
    const savedUserId = localStorage.getItem('user_id');
    const savedUserName = localStorage.getItem('user_name');
    if (!savedUserId) {
      this.router.navigate(['/login']);
      return;
    } else {
      this.tallerData.id_taller = parseInt(savedUserId, 10);
      if (savedUserName) {
        this.tallerData.razon_social = savedUserName;
      }
      const savedNit = localStorage.getItem('user_nit');
      if (savedNit) {
        this.tallerData.nit = savedNit;
      }
      const savedDireccion = localStorage.getItem('user_direccion');
      if (savedDireccion) {
        this.tallerData.direccion = savedDireccion;
      }
      await this.fetchTallerInfo(this.tallerData.id_taller);
    }

    const savedSidebarState = localStorage.getItem('sidebar_collapsed');
    if (savedSidebarState !== null) {
      this.sidebarCollapsed = JSON.parse(savedSidebarState);
    }

    const savedTheme = localStorage.getItem('theme') || 'dark';
    if (savedTheme === 'dark') {
      this.isDarkMode = true;
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      this.isDarkMode = false;
      document.documentElement.removeAttribute('data-theme');
    }

    // Cargar TODO al inicio para evitar vacíos en las pestañas
    this.loadSolicitudes();
    this.loadMecanicos();
    this.loadServiciosDisponibles();
    this.loadTallerServicios();
    this.loadEspecialidadesDisponibles();
    this.loadTrabajos();

    this.wsService.connect(this.tallerData.id_taller);
    this.wsService.emergency$.subscribe((alerta) => {
      this.procesarAlerta(alerta);
    });
    this.initMap();

    window.addEventListener('online', this.updateOnlineStatus.bind(this));
    window.addEventListener('offline', this.updateOnlineStatus.bind(this));
  }

  private updateOnlineStatus() {
    this.isOnline = navigator.onLine;
    this.cdr.detectChanges();
    if (this.isOnline) {
      this.syncOfflineActions();
    }
  }

  async syncOfflineActions() {
    this.syncingOffline = true;
    this.cdr.detectChanges();
    try {
      const actions = await this.offlineDb.getPendingActions();
      for (const action of actions) {
        try {
          const headers: any = { 'Content-Type': 'application/json' };
          const token = localStorage.getItem('token_taller');
          if (token) headers['Authorization'] = `Bearer ${token}`;
          
          const res = await fetch(action.url, {
            method: action.method,
            headers,
            body: JSON.stringify(action.body)
          });
          
          if (res.ok) {
            await this.offlineDb.deleteAction(action.uuid_offline);
          } else {
            await this.offlineDb.markAsError(action.uuid_offline);
          }
        } catch (e) {
          // Si falla de nuevo por red, se queda pendiente
        }
      }
    } finally {
      this.syncingOffline = false;
      this.cdr.detectChanges();
    }
  }


  async fetchTallerInfo(idTaller: number) {
    try {
      const response = await this.authFetch(`${API_URL}/talleres/${idTaller}`);
      if (response.ok) {
        const data = await response.json();
        this.tallerData.razon_social = data.razon_social;
        this.tallerData.nit = data.nit;
        this.tallerData.direccion = data.direccion_fisica || this.tallerData.direccion;
        this.tallerData.estado_aprobacion = data.estado_aprobacion;
        this.tallerData.ubicacion_base_latitud = data.ubicacion_base_latitud;
        this.tallerData.ubicacion_base_longitud = data.ubicacion_base_longitud;

        // Cargar edición de perfil
        this.perfilEdit.telefono_taller = data.telefono_taller || '';
        this.perfilEdit.cuenta_bancaria = data.cuenta_bancaria || '';
        this.perfilEdit.horario_apertura = data.horario_apertura || '08:00:00';
        this.perfilEdit.horario_cierre = data.horario_cierre || '18:00:00';

        this.cdr.detectChanges();
      }
    } catch (e) {
      console.error('Error fetching taller info:', e);
    }
  }

  changeTab(tab: string) {
    this.currentTab = tab;
    if (tab === 'inicio') {
      this.initMap();
      this.loadSolicitudes();
    } else if (tab === 'incidentes') {
      this.loadSolicitudes();
    } else if (tab === 'equipo') {
      this.loadMecanicos();
    } else if (tab === 'servicios') {
      this.loadServiciosDisponibles();
      this.loadTallerServicios();
    } else if (tab === 'habilidades') {
      this.loadEspecialidadesDisponibles();
      this.loadMecanicos();
    } else if (tab === 'pagos') {
      this.loadTrabajos();
    } else if (tab === 'ordenes') {
      this.loadOrdenes();
    } else if (tab === 'perfil') {
      this.fetchTallerInfo(this.tallerData.id_taller);
    }
    this.cdr.detectChanges();
  }


  ngOnDestroy() {
    this.wsService.disconnect();
    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
    }
  }

  procesarAlerta(alerta: any) {
    if (alerta.type === 'COTIZACION_ACEPTADA') {
      alert(`🎉 ¡El cliente aceptó tu cotización para el incidente #${alerta.id_incidente}! Ya puedes asignarle un técnico.`);
      this.loadSolicitudes();
      return;
    }
    if (alerta.type === 'COTIZACION_RECHAZADA') {
      alert(`😔 El cliente rechazó tu cotización para el incidente #${alerta.id_incidente}.`);
      this.loadSolicitudes();
      return;
    }

    const baseUrl = BASE_URL;

    let ai_text = 'Calculando diagnóstico...';
    if (alerta.evaluacion_ia) {
      if (typeof alerta.evaluacion_ia === 'object' && alerta.evaluacion_ia.diagnostico_ia) {
        ai_text = alerta.evaluacion_ia.diagnostico_ia;
      } else {
        ai_text = alerta.evaluacion_ia;
      }
    }

    this.solicitudes.unshift({
      id_incidente: alerta.id_incidente,
      tipo_problema: alerta.problema,
      nivel_prioridad: alerta.prioridad,
      distancia_km: alerta.distancia_km,
      cliente: alerta.cliente || 'Conductor en Ruta',
      vehiculo: alerta.vehiculo || 'Vehículo asignado',
      transcripcion_audio: alerta.transcripcion_audio,
      url_audio_evidencia: alerta.url_audio_evidencia ? `${baseUrl}/${alerta.url_audio_evidencia}` : null,
      url_foto_evidencia: alerta.url_foto_evidencia ? `${baseUrl}/${alerta.url_foto_evidencia}` : null,
      evaluacion_ia: ai_text
    });

    this.stats.incidentesActivos = this.solicitudes.length;

    this.playNotificationSound();

    if (this.map && alerta.latitud && alerta.longitud) {
      try {
        new google.maps.Marker({
          position: { lat: alerta.latitud, lng: alerta.longitud },
          map: this.map,
          title: `🚨 Emergencia: ${alerta.problema}`,
          icon: 'http://maps.google.com/mapfiles/ms/icons/red-dot.png'
        });
      } catch (e) {
        console.error('Error dibujando marcador de emergencia:', e);
      }
    }

    // Forzar actualización de la vista de Angular
    this.cdr.detectChanges();
  }

  toggleNotificaciones() {
    this.mostrarNotificaciones = !this.mostrarNotificaciones;
  }

  setTipoSonido(tipo: string) {
    this.tipoSonido = tipo;
    localStorage.setItem('tipo_sonido_notificacion', tipo);
    this.playNotificationSound();
  }

  playNotificationSound() {
    if (this.tipoSonido === 'silencio') return;
    
    try {
      const audioCtx = new ((window as any).AudioContext || (window as any).webkitAudioContext)();
      const now = audioCtx.currentTime;

      if (this.tipoSonido === 'telefono') {
        // Soft digital double-chirp/beep like a phone notification
        const playChirp = (timeOffset: number) => {
          const osc1 = audioCtx.createOscillator();
          const osc2 = audioCtx.createOscillator();
          const gainNode = audioCtx.createGain();
          
          osc1.connect(gainNode);
          osc2.connect(gainNode);
          gainNode.connect(audioCtx.destination);
          
          osc1.type = 'sine';
          osc1.frequency.setValueAtTime(987.77, now + timeOffset); // B5
          
          osc2.type = 'sine';
          osc2.frequency.setValueAtTime(1318.51, now + timeOffset); // E6
          
          gainNode.gain.setValueAtTime(0, now + timeOffset);
          gainNode.gain.linearRampToValueAtTime(0.04, now + timeOffset + 0.02);
          gainNode.gain.exponentialRampToValueAtTime(0.001, now + timeOffset + 0.08);
          
          osc1.start(now + timeOffset);
          osc2.start(now + timeOffset);
          osc1.stop(now + timeOffset + 0.09);
          osc2.stop(now + timeOffset + 0.09);
        };
        
        playChirp(0);
        playChirp(0.12);
      } else if (this.tipoSonido === 'campana') {
        // Gentle bell chime
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, now); // C5
        
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.06, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
        
        osc.start(now);
        osc.stop(now + 0.45);
      } else if (this.tipoSonido === 'tritono') {
        // Classic rising digital tri-tone
        const playNote = (freq: number, start: number, duration: number) => {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + start);
          
          gain.gain.setValueAtTime(0, now + start);
          gain.gain.linearRampToValueAtTime(0.04, now + start + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, now + start + duration);
          
          osc.start(now + start);
          osc.stop(now + start + duration + 0.05);
        };
        
        playNote(523.25, 0, 0.1);    // C5
        playNote(659.25, 0.1, 0.1);  // E5
        playNote(783.99, 0.2, 0.2);  // G5
      }
    } catch (e) {
      console.warn('AudioContext falló:', e);
    }
  }

  async guardarHorario() {
    try {
      const response = await this.authFetch(`${API_URL}/talleres/${this.tallerData.id_taller}/horario`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          es_24_7: this.es_24_7,
          horario_apertura: this.horario_apertura,
          horario_cierre: this.horario_cierre
        })
      });

      if (response.ok) {
        alert('¡Horario operativo actualizado!');
      } else {
        alert('Error al actualizar el horario.');
      }
    } catch (e) {
      console.error(e);
      alert('Error de conexión.');
    }
  }

  async loadServicios() {
    try {
      const resTodos = await this.authFetch(`${API_URL}/talleres/servicios/todos`);
      if (resTodos.ok) {
        this.serviciosTodos = await resTodos.json();
      }

      const resSel = await this.authFetch(`${API_URL}/talleres/${this.tallerData.id_taller}/servicios`);
      if (resSel.ok) {
        this.serviciosSeleccionados = await resSel.json();
      }

      const resTaller = await this.authFetch(`${API_URL}/talleres/${this.tallerData.id_taller}`);
      if (resTaller.ok) {
        const tData = await resTaller.json();
        this.es_24_7 = tData.es_24_7 || false;
        if (tData.horario_apertura) this.horario_apertura = tData.horario_apertura.substring(0, 5);
        if (tData.horario_cierre) this.horario_cierre = tData.horario_cierre.substring(0, 5);
      }
    } catch (e) {
      console.error('Error cargando servicios y horarios:', e);
    }
  }

  toggleServicio(id: number) {
    if (this.serviciosSeleccionados.includes(id)) {
      this.serviciosSeleccionados = this.serviciosSeleccionados.filter(sid => sid !== id);
    } else {
      this.serviciosSeleccionados.push(id);
    }
  }

  async guardarServicios() {
    try {
      const response = await this.authFetch(`${API_URL}/talleres/${this.tallerData.id_taller}/servicios`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ servicios_ids: this.serviciosSeleccionados })
      });

      if (response.ok) {
        alert('¡Servicios actualizados con éxito!');
      } else {
        alert('Error al actualizar los servicios.');
      }
    } catch (e) {
      console.error(e);
      alert('Error de red.');
    }
  }

  async loadSolicitudes() {
    try {
      const response = await this.authFetch(`${API_URL}/talleres/${this.tallerData.id_taller}/solicitudes`);
      if (response.ok) {
        this.solicitudes = await response.json();
        this.stats.incidentesActivos = this.solicitudes.length;
        this.cdr.detectChanges();
      }
    } catch (error) {
      console.error("Error cargando solicitudes:", error);
    }
  }


  async loadTrabajos() {
    try {
      const response = await this.authFetch(`${API_URL}/talleres/${this.tallerData.id_taller}/trabajos`);
      if (response.ok) {
        const allTrabajos = await response.json();
         // Incluir todos los estados activos en la lista, incluyendo traslados
        this.trabajos = allTrabajos.filter((t: any) =>
          ['Aceptado', 'En Camino', 'Atendido', 'Por Pagar', 'Completado', 'En Remolque al Taller', 'Ingresado a Taller', 'En Remolque', 'Requiere Traslado'].includes(t.estado)
        );
        this.stats.gananciasHoy = allTrabajos
          .filter((t: any) => t.estado === 'Completado')
          .reduce((total: any, t: any) => total + (t.monto || 0), 0);
        this.stats.completadosHoy = allTrabajos.filter((t: any) => t.estado === 'Completado').length;
        this.stats.canceladosHoy = allTrabajos.filter((t: any) => ['Cancelado', 'cancelado'].includes(t.estado)).length;
        this.stats.incidentesActivos = allTrabajos.filter((t: any) => !['Completado', 'Cancelado', 'cancelado'].includes(t.estado)).length;
        this.cdr.detectChanges();

        // Limpiar marcadores previos del cliente
        this.incidentMarkers.forEach((marker: any) => marker.setMap(null));
        this.incidentMarkers = [];

        // Graficar Incidentes Activos (Clientes)
        this.trabajos.forEach(t => {
          if (this.map && t.latitud && t.longitud && t.estado !== 'Completado') {
            try {
              const marker = new google.maps.Marker({
                position: { lat: parseFloat(t.latitud), lng: parseFloat(t.longitud) },
                map: this.map,
                title: `🚗 Auxilio: ${t.cliente} (${t.problema})`,
                icon: 'http://maps.google.com/mapfiles/ms/icons/red-dot.png'
              });
              this.incidentMarkers.push(marker);
            } catch (e) {
              console.error('Error cargando incidentes en el mapa:', e);
            }
          }
        });
      }
    } catch (error) {
      console.error("Error cargando trabajos:", error);
    }
  }

  async confirmarIngresoTaller(trabajo: any) {
    if (!trabajo.id_asistencia) {
      alert('⚠️ Error: ID de asistencia no disponible para este trabajo.');
      return;
    }
    if (confirm(`¿Confirmar el ingreso físico del vehículo del cliente ${trabajo.cliente} al taller?`)) {
      try {
        const response = await this.authFetch(`${API_URL}/incidentes/asistencias/${trabajo.id_asistencia}/finalizar-en-taller`, {
          method: 'POST'
        });
        if (response.ok) {
          alert('✅ Ingreso a taller confirmado con éxito.');
          this.loadTrabajos();
        } else {
          alert('❌ Error al confirmar el ingreso.');
        }
      } catch (e) {
        console.error(e);
        alert('❌ Error de red al confirmar ingreso.');
      }
    }
  }



  async loadMecanicos() {
    try {
      const response = await this.authFetch(`${API_URL}/talleres/${this.tallerData.id_taller}/tecnicos`);
      if (response.ok) {
        this.mecanicos = await response.json();

        // Limpiar marcadores previos de técnicos
        this.technicianMarkers.forEach((marker: any) => marker.setMap(null));
        this.technicianMarkers = [];

        // Graficar Técnicos
        this.mecanicos.forEach(m => {
          if (this.map && m.ubicacion_actual_latitud && m.ubicacion_actual_longitud) {
            try {
              const marker = new google.maps.Marker({
                position: { lat: m.ubicacion_actual_latitud, lng: m.ubicacion_actual_longitud },
                map: this.map,
                title: `🔧 Técnico: ${m.nombres} ${m.apellidos}`,
                icon: 'http://maps.google.com/mapfiles/ms/icons/green-dot.png'
              });
              this.technicianMarkers.push(marker);
            } catch (e) {
              console.error('Error cargando técnicos en el mapa:', e);
            }
          }
        });
        this.cdr.detectChanges();
      }
    } catch (error) {
      console.error("Error cargando mecánicos:", error);
    }
  }


  async registrarMecanico() {
    this.mecanicoError = '';
    this.mecanicoSuccess = false;

    if (!this.nuevoMecanico.nombres || !this.nuevoMecanico.nombres.trim()) {
      this.mecanicoError = 'Debes ingresar el nombre del técnico.';
      return;
    }
    if (!this.nuevoMecanico.apellidos || !this.nuevoMecanico.apellidos.trim()) {
      this.mecanicoError = 'Debes ingresar el apellido del técnico.';
      return;
    }

    this.creandoMecanico = true;

    try {
      // Generación automática del correo corporativo
      const nombreLimpio = this.nuevoMecanico.nombres.toLowerCase().trim().replace(/\s+/g, '');
      const apellidoPaterno = this.nuevoMecanico.apellidos.toLowerCase().trim().split(/\s+/)[0];

      let siglasTaller = 't';
      if (this.tallerData.razon_social) {
        const words = this.tallerData.razon_social.trim().split(/\s+/);
        if (words.length === 1) {
          siglasTaller = words[0].substring(0, 2).toLowerCase();
        } else {
          siglasTaller = (words[0][0] + words[1][0]).toLowerCase();
        }
      }

      this.nuevoMecanico.correo = `${nombreLimpio}${apellidoPaterno}_${siglasTaller}@asiscar.com`;

      const response = await this.authFetch(`${API_URL}/talleres/${this.tallerData.id_taller}/tecnicos`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          ...this.nuevoMecanico,
          id_taller: this.tallerData.id_taller
        })
      });

      const data = await response.json();
      if (response.ok) {
        this.mecanicoSuccess = true;
        this.nuevoMecanico = { nombres: '', apellidos: '', ci_tecnico: '', telefono_contacto: '', correo: '', password: '' };
        this.loadMecanicos();
      } else {
        this.mecanicoError = data.detail || 'Error al registrar mecánico';
      }
    } catch (error) {
      this.mecanicoError = 'Error de conexión con el servidor';
    } finally {
      this.creandoMecanico = false;
    }
  }

  // Función exclusiva para desarrollo: permite cambiar de vista rápidamente
  toggleEstado() {
    this.tallerData.estado_aprobacion = this.tallerData.estado_aprobacion === 'Pendiente' ? 'Aprobado' : 'Pendiente';
  }

  onFileSelected(event: any, tipo: 'nit' | 'local') {
    const file = event.target.files[0];
    if (file) {
      if (tipo === 'nit') this.nitFile = file;
      if (tipo === 'local') this.localFile = file;
    }
  }

  async uploadDocumentos() {
    if (!this.nitFile && !this.localFile) return;

    this.uploading = true;
    const formData = new FormData();
    if (this.nitFile) formData.append('foto_nit', this.nitFile);
    if (this.localFile) formData.append('foto_local', this.localFile);

    try {
      const response = await this.authFetch(`${API_URL}/talleres/${this.tallerData.id_taller}/upload-docs`, {
        method: 'POST',
        body: formData
      });

      const data = await response.json();
      if (response.ok) {
        this.uploadSuccess = true;
        this.tallerData.foto_nit_url = data.foto_nit_url;
        this.tallerData.foto_local_url = data.foto_local_url;
        alert('✅ ¡Documentos subidos con éxito!');
      } else {
        alert('❌ No se pudieron subir los documentos: ' + (data.detail || 'Intente nuevamente.'));
      }
    } catch (error) {
      console.error("Error subiendo documentos:", error);
      alert('❌ Error de conexión al subir documentos.');
    } finally {
      this.uploading = false;
    }
  }

  async resetPassword(mec: any) {
    const newPass = window.prompt(`Ingresa la nueva contraseña temporal para ${mec.nombres}:`);
    if (!newPass || newPass.trim().length < 6) {
      if (newPass !== null) alert('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    try {
      const response = await this.authFetch(`${API_URL}/talleres/tecnicos/${mec.id_tecnico}/resetear-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ new_password: newPass })
      });

      if (response.ok) {
        alert('Contraseña reseteada con éxito. El técnico deberá cambiarla en la app móvil.');
      } else {
        alert('Error al resetear la contraseña.');
      }
    } catch (error) {
      console.error(error);
      alert('Error de conexión.');
    }
  }

  async aceptarServicio(solicitud: any) {
    if (solicitud.procesando) return;
    solicitud.procesando = true;
    try {
      const response = await this.authFetch(`${API_URL}/incidentes/${solicitud.id_incidente}/aceptar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_taller: this.tallerData.id_taller,
          id_tecnico: solicitud.id_tecnico_seleccionado
        })
      });

      if (response.ok) {
        this.solicitudes = this.solicitudes.filter(s => s.id_incidente !== solicitud.id_incidente);
        this.stats.incidentesActivos = this.solicitudes.length;
        this.stats.completadosHoy += 1;
        alert('¡Servicio tomado exitosamente!');
      } else {
        solicitud.procesando = false;
        alert('Error al tomar el servicio.');
      }
    } catch (e) {
      console.error('Error tomando el servicio:', e);
    }
  }

  async enviarCotizacion(sol: any) {
    if (!sol.cot_monto || sol.cot_monto <= 0) {
      alert("Por favor ingresa un monto válido.");
      return;
    }
    if (!sol.cot_tiempo || sol.cot_tiempo <= 0) {
      alert("Por favor ingresa un tiempo estimado válido.");
      return;
    }
    sol.procesandoCotizacion = true;
    try {
      const response = await this.authFetch(`${API_URL}/incidentes/${sol.id_incidente}/cotizar?id_taller=${this.tallerData.id_taller}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          monto_estimado: sol.cot_monto,
          tiempo_estimado_minutos: sol.cot_tiempo,
          comentario: sol.cot_comentario || ''
        })
      });
      if (response.ok) {
        alert("¡Cotización enviada con éxito!");
        this.loadSolicitudes();
      } else {
        alert("Error al enviar la cotización.");
      }
    } catch (e) {
      console.error(e);
      alert("Error de red al enviar la cotización.");
    } finally {
      sol.procesandoCotizacion = false;
    }
  }

  rechazarServicio(solicitud: any) {
    if (confirm('¿Estás seguro de que deseas rechazar este auxilio vial?')) {
      this.solicitudes = this.solicitudes.filter(s => s.id_incidente !== solicitud.id_incidente);
      this.stats.incidentesActivos = this.solicitudes.length;
      this.cdr.detectChanges();
    }
  }

  async loadServiciosDisponibles() {

    try {
      const response = await this.authFetch(`${API_URL}/talleres/servicios/todos`);
      if (response.ok) {
        this.serviciosDisponibles = await response.json();
        this.cdr.detectChanges();
      } else {

        this.serviciosDisponibles = [
          { id_servicio: 1, nombre_servicio: 'Diagnóstico por Escáner y Reparación de Sistemas Eléctricos' },
          { id_servicio: 2, nombre_servicio: 'Mantenimiento de Suspensión, Frenos y Neumáticos' },
          { id_servicio: 3, nombre_servicio: 'Suministro e Inspección Rápida de Fluidos (Aceite/Combustible)' },
          { id_servicio: 4, nombre_servicio: 'Reparación de Chapas y Codificación de Llaves Inteligentes' },
          { id_servicio: 5, nombre_servicio: 'Servicio de Auxilio Vial y Traslado en Grúa' },
          { id_servicio: 6, nombre_servicio: 'Mecánica Preventiva, Afinamiento y Reparación de Motor' },
          { id_servicio: 7, nombre_servicio: 'Mantenimiento Integral del Sistema de Refrigeración' }
        ];
      }
    } catch (e) {
      console.error(e);
      this.serviciosDisponibles = [
        { id_servicio: 1, nombre_servicio: 'Diagnóstico por Escáner y Reparación de Sistemas Eléctricos' },
        { id_servicio: 2, nombre_servicio: 'Mantenimiento de Suspensión, Frenos y Neumáticos' },
        { id_servicio: 3, nombre_servicio: 'Suministro e Inspección Rápida de Fluidos (Aceite/Combustible)' },
        { id_servicio: 4, nombre_servicio: 'Reparación de Chapas y Codificación de Llaves Inteligentes' },
        { id_servicio: 5, nombre_servicio: 'Servicio de Auxilio Vial y Traslado en Grúa' },
        { id_servicio: 6, nombre_servicio: 'Mecánica Preventiva, Afinamiento y Reparación de Motor' },
        { id_servicio: 7, nombre_servicio: 'Mantenimiento Integral del Sistema de Refrigeración' }
      ];
    }
  }

  async loadTallerServicios() {
    try {
      const response = await this.authFetch(`${API_URL}/talleres/${this.tallerData.id_taller}/servicios`);
      if (response.ok) {
        this.serviciosAsociados = await response.json();
        if (!this.serviciosAsociados) {
          this.serviciosAsociados = [];
        }
        this.cdr.detectChanges();
      } else {
        this.serviciosAsociados = [];
        this.cdr.detectChanges();
      }
    } catch (e) {
      console.error(e);
      this.serviciosAsociados = [];
      this.cdr.detectChanges();
    }
  }

  async vincularServicio() {
    if (!this.nuevoServicioId) return;
    try {
      const response = await this.authFetch(`${API_URL}/talleres/${this.tallerData.id_taller}/servicios`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_servicio: Number(this.nuevoServicioId),
          precio: this.nuevoServicioPrecio,
          tiempo: this.nuevoServicioTiempo
        })
      });
      if (response.ok) {
        alert('✅ Servicio vinculado al taller.');
        this.loadTallerServicios();
      } else {
        // Fallback simulación
        const serv = this.serviciosDisponibles.find(s => s.id_servicio === Number(this.nuevoServicioId));
        if (serv && !this.serviciosAsociados.some(s => s.id_servicio === serv.id_servicio)) {
          this.serviciosAsociados.push({
            id_servicio: serv.id_servicio,
            nombre_servicio: serv.nombre_servicio,
            precio_especifico_taller: this.nuevoServicioPrecio || 50.0,
            tiempo_estimado_minutos: this.nuevoServicioTiempo || 30
          });
          alert('✅ Servicio vinculado al taller.');
        }
      }
    } catch (e) {
      console.error(e);
      const serv = this.serviciosDisponibles.find(s => s.id_servicio === Number(this.nuevoServicioId));
      if (serv && !this.serviciosAsociados.some(s => s.id_servicio === serv.id_servicio)) {
        this.serviciosAsociados.push({
          id_servicio: serv.id_servicio,
          nombre_servicio: serv.nombre_servicio,
          precio_especifico_taller: this.nuevoServicioPrecio || 50.0,
          tiempo_estimado_minutos: this.nuevoServicioTiempo || 30
        });
        alert('✅ Servicio vinculado al taller.');
      }
    }
  }

  async loadEspecialidadesDisponibles() {
    try {
      const response = await this.authFetch(`${API_URL}/talleres/especialidades-disponibles`);
      if (response.ok) {
        this.especialidadesDisponibles = await response.json();
        this.cdr.detectChanges();
      } else {

        this.especialidadesDisponibles = [
          { id_especialidad: 1, nombre_especialidad: 'Electricista Automotriz' },
          { id_especialidad: 2, nombre_especialidad: 'Mecánico de Auxilio Rápido' },
          { id_especialidad: 3, nombre_especialidad: 'Operador de Grúas y Rescate' },
          { id_especialidad: 4, nombre_especialidad: 'Cerrajero de Vehículos' },
          { id_especialidad: 5, nombre_especialidad: 'Técnico en Suspensión y Neumáticos' },
          { id_especialidad: 6, nombre_especialidad: 'Especialista en Sistemas de Enfriamiento' }
        ];
      }
    } catch (e) {
      console.error(e);
      this.especialidadesDisponibles = [
        { id_especialidad: 1, nombre_especialidad: 'Electricista Automotriz' },
        { id_especialidad: 2, nombre_especialidad: 'Mecánico de Auxilio Rápido' },
        { id_especialidad: 3, nombre_especialidad: 'Operador de Grúas y Rescate' },
        { id_especialidad: 4, nombre_especialidad: 'Cerrajero de Vehículos' },
        { id_especialidad: 5, nombre_especialidad: 'Técnico en Suspensión y Neumáticos' },
        { id_especialidad: 6, nombre_especialidad: 'Especialista en Sistemas de Enfriamiento' }
      ];
    }
  }

  async seleccionarTecnicoParaEsp(mec: any) {
    this.tecnicoSeleccionadoParaEsp = mec;
    this.editandoEspecialidades = false;
    try {
      const response = await this.authFetch(`${API_URL}/talleres/tecnicos/${mec.id_tecnico}/especialidades`);
      if (response.ok) {
        const serverEsp = await response.json() || [];
        const cached = localStorage.getItem(`tecnico_${mec.id_tecnico}_esp`);
        const cachedEsp = cached ? JSON.parse(cached) : [];
        const unicas = new Map();
        [...serverEsp, ...cachedEsp].forEach(e => unicas.set(e.id_especialidad, e));
        this.tecnicoEspecialidades = Array.from(unicas.values());
      } else {
        const cached = localStorage.getItem(`tecnico_${mec.id_tecnico}_esp`);
        this.tecnicoEspecialidades = cached ? JSON.parse(cached) : [];
      }
    } catch (e) {
      console.error(e);
      const cached = localStorage.getItem(`tecnico_${mec.id_tecnico}_esp`);
      this.tecnicoEspecialidades = cached ? JSON.parse(cached) : [];
    }
  }

  async vincularEspecialidad(idEsp: number) {
    if (!this.tecnicoSeleccionadoParaEsp) return;
    try {
      const response = await this.authFetch(`${API_URL}/talleres/tecnicos/${this.tecnicoSeleccionadoParaEsp.id_tecnico}/especialidades`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_especialidad: Number(idEsp) })
      });
      if (response.ok) {
        const espObj = this.especialidadesDisponibles.find(e => e.id_especialidad === idEsp);
        if (espObj && !this.tecnicoEspecialidades.some(e => e.id_especialidad === idEsp)) {
          this.tecnicoEspecialidades.push(espObj);
          localStorage.setItem(`tecnico_${this.tecnicoSeleccionadoParaEsp.id_tecnico}_esp`, JSON.stringify(this.tecnicoEspecialidades));
        }
        alert('✅ Habilidad vinculada al técnico.');
        this.seleccionarTecnicoParaEsp(this.tecnicoSeleccionadoParaEsp);
      } else {
        const espObj = this.especialidadesDisponibles.find(e => e.id_especialidad === idEsp);
        if (espObj && !this.tecnicoEspecialidades.some(e => e.id_especialidad === idEsp)) {
          this.tecnicoEspecialidades.push(espObj);
          localStorage.setItem(`tecnico_${this.tecnicoSeleccionadoParaEsp.id_tecnico}_esp`, JSON.stringify(this.tecnicoEspecialidades));
          alert('✅ Habilidad vinculada al técnico.');
        }
      }
    } catch (e) {
      console.error(e);
      const espObj = this.especialidadesDisponibles.find(e => e.id_especialidad === idEsp);
      if (espObj && !this.tecnicoEspecialidades.some(e => e.id_especialidad === idEsp)) {
        this.tecnicoEspecialidades.push(espObj);
        localStorage.setItem(`tecnico_${this.tecnicoSeleccionadoParaEsp.id_tecnico}_esp`, JSON.stringify(this.tecnicoEspecialidades));
        alert('✅ Habilidad vinculada al técnico.');
      }
    }
  }

  async guardarPerfil() {
    try {
      const response = await this.authFetch(`${API_URL}/talleres/${this.tallerData.id_taller}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(this.perfilEdit)
      });
      if (response.ok) {
        alert('✅ Perfil del taller guardado.');
      }
    } catch (e) { console.error(e); }
  }

  logout() {
    localStorage.clear();
    this.router.navigate(['/login']);
  }

  // --- Gestión de Órdenes de Trabajo y Presupuestos (Fase 2) ---
  ordenes: any[] = [];
  activeIncidentes: any[] = [];
  selectedOrder: any = null;
  selectedOrderBitacora: any[] = [];
  selectedOrderPresupuesto: any = null;
  orderFilter: string = 'Todas';
  
  showCreateOrderModal = false;
  showCreatePresupuestoModal = false;
  showOrderDetailModal = false;
  showUpdateStatusModal = false;

  // Formulario nueva orden
  newOrderIncidenteId: any = null;
  newOrderFechaCompromiso: string = '';
  newOrderEstadoRecepcion: string = '';

  // Formulario nuevo presupuesto
  newBudgetDesc: string = '';
  newBudgetGroups: any[] = [];

  // Formulario actualizar estado
  updateStatusState: string = '';
  updateStatusComentario: string = '';

  async loadOrdenes() {
    try {
      const response = await this.authFetch(`${API_URL}/reparaciones/ordenes`);
      if (response.ok) {
        this.ordenes = await response.json();
        this.cdr.detectChanges();
      }
    } catch (e) {
      console.error('Error cargando órdenes de trabajo:', e);
    }
  }

  async abrirCrearOrden() {
    this.newOrderIncidenteId = null;
    this.newOrderFechaCompromiso = '';
    this.newOrderEstadoRecepcion = 'Vehículo recibido físicamente en el taller para su diagnóstico.';
    this.showCreateOrderModal = true;
    
    // Filtrar los incidentes activos en estado 'Ingresado a Taller'
    this.activeIncidentes = this.trabajos.filter((t: any) => t.estado === 'Ingresado a Taller');
    this.cdr.detectChanges();
  }

  async registrarOrdenTrabajo() {
    if (!this.newOrderIncidenteId) {
      alert('Debe seleccionar un incidente de origen.');
      return;
    }
    try {
      // 1. Obtener detalles del incidente para extraer id_cliente e id_vehiculo
      const resInc = await this.authFetch(`${API_URL}/incidentes/${this.newOrderIncidenteId}`);
      if (!resInc.ok) {
        alert('Error al consultar detalles del incidente de origen.');
        return;
      }
      const incData = await resInc.json();

      // 2. Crear la orden de trabajo
      const payload = {
        id_cliente: incData.id_cliente,
        id_vehiculo: incData.id_vehiculo,
        id_incidente_origen: Number(this.newOrderIncidenteId),
        estado_recepcion: this.newOrderEstadoRecepcion,
        fecha_compromiso_entrega: this.newOrderFechaCompromiso ? new Date(this.newOrderFechaCompromiso).toISOString() : null
      };

      const resOrder = await this.authFetch(`${API_URL}/reparaciones/ordenes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (resOrder.ok) {
        alert('✅ Orden de trabajo creada exitosamente.');
        this.showCreateOrderModal = false;
        this.loadOrdenes();
        this.loadTrabajos(); // recargar para actualizar estados
      } else {
        const err = await resOrder.json();
        alert('❌ Error al crear orden: ' + (err.detail || 'Error desconocido'));
      }
    } catch (e) {
      console.error(e);
      alert('Error de conexión.');
    }
  }

  abrirCrearPresupuesto(orden: any) {
    this.selectedOrder = orden;
    this.newBudgetDesc = '';
    this.newBudgetGroups = [
      {
        nombre: 'Sistema Eléctrico',
        es_critico: true,
        items: [
          { descripcion: 'Instalación y pruebas eléctricas', tipo_item: 'Mano de Obra', categoria: 'Eléctrico', cantidad: 1, precio_unitario: 150.0 }
        ]
      }
    ];
    this.showCreatePresupuestoModal = true;
    this.cdr.detectChanges();
  }

  agregarGrupoPresupuesto() {
    this.newBudgetGroups.push({
      nombre: '',
      es_critico: false,
      items: [
        { descripcion: '', tipo_item: 'Repuesto', categoria: 'Mecánica', cantidad: 1, precio_unitario: 0.0 }
      ]
    });
    this.cdr.detectChanges();
  }

  eliminarGrupoPresupuesto(idx: number) {
    this.newBudgetGroups.splice(idx, 1);
    this.cdr.detectChanges();
  }

  agregarItemAGrupo(groupIdx: number) {
    this.newBudgetGroups[groupIdx].items.push({
      descripcion: '',
      tipo_item: 'Repuesto',
      categoria: 'Mecánica',
      cantidad: 1,
      precio_unitario: 0.0
    });
    this.cdr.detectChanges();
  }

  eliminarItemDeGrupo(groupIdx: number, itemIdx: number) {
    this.newBudgetGroups[groupIdx].items.splice(itemIdx, 1);
    this.cdr.detectChanges();
  }

  async enviarPresupuesto() {
    if (!this.selectedOrder) return;
    
    // Validar datos básicos
    for (let i = 0; i < this.newBudgetGroups.length; i++) {
      const g = this.newBudgetGroups[i];
      if (!g.nombre || !g.nombre.trim()) {
        alert(`El nombre del grupo ${i + 1} no puede estar vacío.`);
        return;
      }
      if (g.items.length === 0) {
        alert(`El grupo "${g.nombre}" debe tener al menos un ítem.`);
        return;
      }
      for (let j = 0; j < g.items.length; j++) {
        const item = g.items[j];
        if (!item.descripcion || !item.descripcion.trim()) {
          alert(`La descripción del ítem ${j + 1} en el grupo "${g.nombre}" no puede estar vacía.`);
          return;
        }
        if (item.cantidad <= 0 || item.precio_unitario < 0) {
          alert(`Cantidad o precio inválido en el grupo "${g.nombre}".`);
          return;
        }
      }
    }

    // Aplanar los ítems según requiere el backend
    const detalles: any[] = [];
    this.newBudgetGroups.forEach(g => {
      g.items.forEach((item: any) => {
        detalles.push({
          categoria: item.categoria,
          grupo_falla: g.nombre.trim(),
          es_critico: g.es_critico,
          tipo_item: item.tipo_item,
          item_descripcion: item.descripcion.trim(),
          cantidad: item.cantidad,
          precio_unitario: item.precio_unitario
        });
      });
    });

    const payload = {
      descripcion_general: this.newBudgetDesc || 'Presupuesto de reparación física.',
      version: 'Inicial',
      detalles: detalles
    };

    try {
      const response = await this.authFetch(`${API_URL}/reparaciones/ordenes/${this.selectedOrder.id_orden}/presupuestos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (response.ok) {
        alert('✅ Presupuesto enviado al cliente con éxito.');
        this.showCreatePresupuestoModal = false;
        this.loadOrdenes();
      } else {
        const err = await response.json();
        alert('❌ Error al registrar presupuesto: ' + (err.detail || 'Error desconocido'));
      }
    } catch (e) {
      console.error(e);
      alert('Error de red al enviar el presupuesto.');
    }
  }

  async verDetalleOrden(orden: any) {
    this.selectedOrder = orden;
    this.selectedOrderBitacora = [];
    this.selectedOrderPresupuesto = null;
    this.showOrderDetailModal = true;
    this.cdr.detectChanges();

    try {
      // 1. Cargar la bitácora de la orden
      const resBit = await this.authFetch(`${API_URL}/reparaciones/ordenes/${orden.id_orden}/bitacora`);
      if (resBit.ok) {
        this.selectedOrderBitacora = await resBit.json();
      }

      // 2. Cargar los presupuestos de la orden
      const resPres = await this.authFetch(`${API_URL}/reparaciones/ordenes/${orden.id_orden}/presupuestos`);
      if (resPres.ok) {
        const presupuestos = await resPres.json();
        if (presupuestos && presupuestos.length > 0) {
          // Tomar el presupuesto más reciente
          this.selectedOrderPresupuesto = presupuestos[presupuestos.length - 1];
        }
      }
      this.cdr.detectChanges();
    } catch (e) {
      console.error('Error cargando detalles de la orden:', e);
    }
  }

  abrirActualizarEstado(orden: any) {
    this.selectedOrder = orden;
    this.updateStatusState = orden.estado_trabajo;
    this.updateStatusComentario = '';
    this.showUpdateStatusModal = true;
    this.cdr.detectChanges();
  }

  async enviarActualizacionEstado() {
    if (!this.selectedOrder) return;
    if (!this.updateStatusState) {
      alert('Debe seleccionar un estado válido.');
      return;
    }

    try {
      const response = await this.authFetch(`${API_URL}/reparaciones/ordenes/${this.selectedOrder.id_orden}/estado`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          estado_trabajo: this.updateStatusState,
          comentario: this.updateStatusComentario || `Se cambia el estado a ${this.updateStatusState}`
        })
      });

      if (response.ok) {
        alert(`✅ Estado de la orden cambiado a "${this.updateStatusState}" correctamente.`);
        this.showUpdateStatusModal = false;
        if (this.showOrderDetailModal) {
          // Si estaba en la vista detalle, refrescar
          const updatedOrder = await response.json();
          this.verDetalleOrden(updatedOrder);
        }
        this.loadOrdenes();
      } else {
        const err = await response.json();
        alert('❌ Error al actualizar estado: ' + (err.detail || 'Error desconocido'));
      }
    } catch (e) {
      console.error(e);
      alert('Error de conexión.');
    }
  }

  getGruposPresupuestoCargado(): any[] {
    if (!this.selectedOrderPresupuesto || !this.selectedOrderPresupuesto.detalles) return [];
    
    const grps = new Map();
    this.selectedOrderPresupuesto.detalles.forEach((det: any) => {
      const key = det.grupo_falla || 'General';
      if (!grps.has(key)) {
        grps.set(key, {
          nombre: key,
          es_critico: det.es_critico,
          estado_item: det.estado_item,
          items: []
        });
      }
      grps.get(key).items.push(det);
    });
    
    return Array.from(grps.values());
  }

  calcularSubtotalGrupoCargado(grupo: any): number {
    return grupo.items.reduce((total: number, item: any) => total + (item.subtotal || 0), 0);
  }

  filtrarOrdenes(): any[] {
    if (this.orderFilter === 'Todas') {
      return this.ordenes;
    }
    return this.ordenes.filter(o => o.estado_trabajo === this.orderFilter);
  }
}

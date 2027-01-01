"""Millimetre board space: +X right, +Y up. UVs follow the original artwork."""
from math import cos, sin, tau
from struct import Struct

from PySide6.QtQuick3D import QQuick3DGeometry
from PySide6.QtGui import QVector3D

VERTEX = Struct("<8f")


class PackageMesh(QQuick3DGeometry):
    def rebuild(self, width, height, parts):
        self.clear()
        vertices = bytearray()
        high = 0.
        for part in parts[:6000]:
            x, y = part["x"] - width/2, height/2 - part["y"]
            a, b = part["w"]/2, part["h"]/2
            z = part["base"]
            top = z + part["z"]
            high = max(high, top)
            if part["round"]:
                ring = [(x + a*cos(i*tau/20), y + b*sin(i*tau/20)) for i in range(20)]
            else:
                ring = [(x-a,y-b), (x+a,y-b), (x+a,y+b), (x-a,y+b)]

            def vertex(point, elevation, normal):
                u, v = point
                vertices.extend(VERTEX.pack(u, v, elevation, *normal, .5+u/width, .5+v/height))

            for start, end in zip(ring, ring[1:] + ring[:1]):
                dx, dy = end[0]-start[0], end[1]-start[1]
                length = max(1e-6, (dx*dx+dy*dy)**.5)
                normal = (dy/length, -dx/length, 0)
                for point in ((x,y), start, end):
                    vertex(point, top, (0,0,1))
                for point, elevation in ((start,z),(end,z),(end,top),(start,z),(end,top),(start,top)):
                    vertex(point, elevation, normal)

        self.setStride(VERTEX.size)
        self.setVertexData(bytes(vertices))
        self.setBounds(QVector3D(-width/2,-height/2,0), QVector3D(width/2,height/2,high))
        self.setPrimitiveType(self.PrimitiveType.Triangles)
        attr = self.Attribute
        for semantic, offset in [(attr.Semantic.PositionSemantic,0), (attr.Semantic.NormalSemantic,12),
                                 (attr.Semantic.TexCoordSemantic,24)]:
            self.addAttribute(semantic, offset, attr.ComponentType.F32Type)
        self.update()
